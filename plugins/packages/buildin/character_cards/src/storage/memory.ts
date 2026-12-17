import type { Storage } from "../../../../../types/v201/storage";
import type { StorageRecordGuard, StorageSourceGuard, StorageMergeDescriptor } from "../../../../../types/v201/storage.generated";
import { MemoryDatabase } from "../../../../shared/memory";
import merge from "./memory-merge.json";
import { closeMemoryIndexes } from "../search/state";

export const characterMerge = merge as StorageMergeDescriptor;
export type ObjectMutation = Storage.ObjectMutation;

/** The role adapter retains the existing namespace and sync identity on the common ACB engine. */
export class CharacterMemoryDatabase extends MemoryDatabase {
  static async open(): Promise<CharacterMemoryDatabase> {
    const directory = ToolPkg.getSpaceDataDir();
    if (typeof directory !== "string" || directory.trim() === "") throw new Error("Plugin data directory is unavailable");
    return new CharacterMemoryDatabase(await Tools.Storage.objects.open({ path: directory + "/memory.sqlite", merge: characterMerge }));
  }

  override scoped(scope: string): CharacterMemoryDatabase { return new CharacterMemoryDatabase(this.database, scope); }

  override async close(): Promise<void> { await closeMemoryIndexes(this); return super.close(); }

  /** Device-local scheduling remains outside synchronized memory source records. */
  override commit(mutations: ObjectMutation[], guards: StorageRecordGuard[] = [], sourceGuard?: StorageSourceGuard): Promise<Storage.Receipt> {
    return super.commit(mutations.map(mutation => {
      if (mutation.op !== "put" || mutation.collection !== "owners" || mutation.value === null || typeof mutation.value !== "object" || Array.isArray(mutation.value)) return mutation;
      const settings = mutation.value.settings;
      if (settings === null || typeof settings !== "object" || Array.isArray(settings) || settings.nextAutoSaveRunAtMs === 0) return mutation;
      return { ...mutation, value: { ...mutation.value, settings: { ...settings, nextAutoSaveRunAtMs: 0 } } };
    }), guards, sourceGuard);
  }
}
