//! Android in-process CoreLink client. No Dart ports, engine or UI thread involved.
use crate::OperitFlutterBridge;
use futures_util::FutureExt;
use jni::objects::{GlobalRef, JObject, JString, JValue};
use jni::sys::{jboolean, jlong};
use jni::{JNIEnv, JavaVM};
use operit_link::{CoreCallRequest, CoreEventKind, CoreLinkSharedClient, CoreValue, CoreWatchRequest};
use std::panic::AssertUnwindSafe;
use std::sync::Arc;
use tokio::sync::oneshot;

struct Receiver {
    vm: JavaVM,
    sink: GlobalRef,
}

impl Receiver {
    // Native workers stay attached between submissions. Never leave local references
    // or a pending Java exception on a worker shared with other Host tasks.
    fn deliver(&self, value: Option<&str>, terminal: bool) -> Result<bool, String> {
        let mut env = operit_host_android_native::attachCurrentThread(&self.vm)
            .map_err(|e| e.to_string())?;
        let result = env.with_local_frame(8, |env| -> jni::errors::Result<bool> {
            let text = match value {
                Some(value) => JObject::from(env.new_string(value)?),
                None => JObject::null(),
            };
            let method = if terminal { "finish" } else { "receive" };
            env.call_method(self.sink.as_obj(), method, "(Ljava/lang/String;)Z", &[JValue::Object(&text)])?.z()
        });
        result.map_err(|error| {
            let _ = env.exception_clear();
            error.to_string()
        })
    }

    fn send(&self, value: &CoreValue) -> Result<bool, String> {
        // Outside Link's attachment encoder snapshots serialize as values and
        // byte responses (including extension logos) as unsigned byte arrays.
        let json = serde_json::to_string(value).map_err(|e| e.to_string())?;
        self.deliver(Some(&json), false)
    }

    async fn execute(
        &self,
        client: Arc<dyn CoreLinkSharedClient + Send + Sync>,
        watch: bool,
        target: String,
        method: String,
        args: CoreValue,
        mut cancelled: oneshot::Receiver<()>,
    ) -> Result<(), String> {
        if cancelled.try_recv().is_ok() { return Ok(()); }
        let id = operit_link::nextCoreRouteRequestId(&method);
        if !watch {
            let response = client.call(CoreCallRequest::new(id, target, method, args)).await;
            self.send(&response.result.map_err(|e| e.to_string())?)?;
            return Ok(());
        }
        let mut stream = client.watch(CoreWatchRequest::new(id, target, method, args))
            .await.map_err(|e| e.to_string())?;
        let mut base: Option<CoreValue> = None;
        // A watch-open is a Link transaction. Wait for its acknowledgement so
        // dropping the stream sends watch-close on the shared carrier.
        loop {
            let event = tokio::select! {
                biased;
                _ = &mut cancelled => break,
                event = stream.recv() => match event {
                    Some(event) => event,
                    None => return Err("CoreLink watch disconnected".into()),
                },
            };
            if event.kind == CoreEventKind::Completed { break; }
            let value = event.value.materialize().map_err(|e| e.to_string())?;
            let current = match event.kind {
                CoreEventKind::Snapshot | CoreEventKind::Changed => value,
                // Stream edits (e.g. ChatDisplayEvent::Chunk) can also use Delta.
                // Only Link's marked structural patches require a preceding snapshot.
                CoreEventKind::Delta if matches!(&value, CoreValue::Map(m) if m.contains_key("$coreDelta")) => {
                    base.take().ok_or("CoreLink delta without snapshot")?.intoIncrementalDelta(&value)?
                }
                CoreEventKind::Delta => {
                    if !self.send(&value)? { break; }
                    continue;
                }
                CoreEventKind::Completed => break,
            };
            if !self.send(&current)? { break; }
            base = Some(current);
        }
        Ok(())
    }
}

/// The process host keeps the runtime alive during submission. The scheduled
/// request owns its client, receiver and stream until cancellation or completion.
#[no_mangle]
pub unsafe extern "system" fn Java_app_operit_AndroidCoreLink_start(
    mut env: JNIEnv,
    _this: JObject,
    handle: jlong,
    watch: jboolean,
    target: JString,
    method: JString,
    args: JString,
    sink: JObject,
) -> jlong {
    let submission = std::panic::catch_unwind(AssertUnwindSafe(|| -> Result<jlong, String> {
        let bridge = (handle as *const OperitFlutterBridge).as_ref().ok_or("Core runtime is closed")?;
        let target = String::from(env.get_string(&target).map_err(|e| e.to_string())?);
        let method = String::from(env.get_string(&method).map_err(|e| e.to_string())?);
        let args = String::from(env.get_string(&args).map_err(|e| e.to_string())?);
        let args = serde_json::from_str::<CoreValue>(&args).map_err(|e| e.to_string())?;
        let receiver = Receiver {
            vm: env.get_java_vm().map_err(|e| e.to_string())?,
            sink: env.new_global_ref(sink).map_err(|e| e.to_string())?,
        };
        let client = bridge.dispatchClient();
        let (cancel, cancelled) = oneshot::channel::<()>();
        bridge.runtimeTaskScheduler().scheduleHostRuntimeAsyncTask("android-core-link", Box::new(move || {
            Box::pin(async move {
                let request = receiver.execute(client, watch != 0, target, method, args, cancelled);
                let outcome = AssertUnwindSafe(request).catch_unwind().await;
                let error = outcome.unwrap_or_else(|_| Err("CoreLink request panicked".into())).err();
                let _ = receiver.deliver(error.as_deref(), true);
            })
        })).map_err(|e| e.to_string())?;
        Ok(Box::into_raw(Box::new(cancel)) as jlong)
    }));
    match submission {
        Ok(Ok(token)) => token,
        other => {
            let error = match other { Ok(Err(e)) => e, _ => "CoreLink submission panicked".into() };
            let _ = env.throw_new("java/lang/IllegalStateException", error);
            0
        }
    }
}

/// Called exactly once by the corresponding callbackFlow's awaitClose, even
/// after normal completion. Dropping the future unregisters the Core watch.
#[no_mangle]
pub unsafe extern "system" fn Java_app_operit_AndroidCoreLink_release(
    _env: JNIEnv, _this: JObject, token: jlong,
) {
    if token != 0 {
        let cancel = Box::from_raw(token as *mut oneshot::Sender<()>);
        let _ = cancel.send(());
    }
}
