part of '../../edition_controls.dart';

/// IconData identifies commands in Operit models and the plugin protocol.
/// The Miuix edition paints only vectors, even for unfamiliar plugin icons.
class EditionIcon extends StatelessWidget {
  const EditionIcon(this.icon, {
    super.key,
    this.size,
    this.color,
    this.shadows,
    this.semanticLabel,
  });

  final IconData? icon;
  final double? size;
  final Color? color;
  final List<Shadow>? shadows;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return Icon(icon, 
        size: size,
        color: color,
        shadows: shadows,
        semanticLabel: semanticLabel,
      );
    final theme = IconTheme.of(context);
    final extent = size ?? theme.size ?? 24;
    if (icon == null) return SizedBox.square(dimension: extent);
    final tint = color ?? theme.color ?? MiuixContentColor.of(context);
    return MiuixIcon(
      vector: editionVector(icon),
      size: extent,
      tint: tint.withValues(alpha: tint.a * (theme.opacity ?? 1)),
      contentDescription: semanticLabel,
    );
  }
}

MiuixVectorIcon editionVector(IconData? icon) {
  const symbols = MiuixIcons.os4;
  return switch (icon) {
    Icons.add || Icons.add_outlined || Icons.add_rounded || Icons.zoom_in ||
        Icons.zoom_in_outlined => symbols.add,
    Icons.bookmark => symbols.addBookmark,
    Icons.add_circle_outline || Icons.add_task_rounded ||
        Icons.playlist_add_rounded => symbols.addCircle,
    Icons.create_new_folder_outlined => symbols.addFolder,
    Icons.assistant || Icons.auto_awesome || Icons.auto_awesome_outlined ||
        Icons.auto_awesome_rounded || Icons.auto_fix_high ||
        Icons.auto_fix_high_outlined || Icons.face_retouching_natural_outlined ||
        Icons.lightbulb || Icons.psychology || Icons.psychology_outlined ||
        Icons.smart_toy || Icons.smart_toy_outlined => symbols.aiScan,
    Icons.alarm => symbols.alarm,
    Icons.call => symbols.answer,
    Icons.difference_outlined => symbols.verticalSplit,
    Icons.picture_in_picture => symbols.horizontalSplit,
    Icons.pets => _paw,
    Icons.sports_esports => _gamepad,
    Icons.add_photo_alternate_outlined => symbols.album,
    Icons.filter_none => symbols.all,
    Icons.login_rounded => symbols.answer,
    Icons.monitor_heart_outlined => symbols.appRecording,
    Icons.arrow_back || Icons.arrow_back_ios_new_rounded ||
        Icons.arrow_back_rounded => symbols.back,
    Icons.dark_mode || Icons.dark_mode_outlined || Icons.wallpaper_outlined => symbols.background,
    Icons.archive || Icons.archive_outlined || Icons.backup_outlined ||
        Icons.folder_zip_outlined => symbols.backup,
    Icons.account_balance_wallet_outlined || Icons.attach_money || Icons.money ||
        Icons.payments_outlined => symbols.bankCards,
    Icons.search_off || Icons.search_off_outlined || Icons.search_off_rounded => MiuixIcons.basic.searchCleanup,
    Icons.admin_panel_settings_outlined || Icons.admin_panel_settings_rounded ||
        Icons.block || Icons.block_outlined || Icons.block_rounded ||
        Icons.gavel_outlined || Icons.security_outlined || Icons.shield ||
        Icons.shield_outlined || Icons.verified_user_outlined => symbols.blocklist,
    Icons.library_books || Icons.menu_book_rounded => symbols.book,
    Icons.record_voice_over_outlined => symbols.callRecording,
    Icons.cable_rounded || Icons.lan_outlined || Icons.sensors_outlined ||
        Icons.wifi_off_rounded => symbols.carrier,
    Icons.chevron_left || Icons.chevron_left_rounded => symbols.chevronBackward,
    Icons.arrow_forward || Icons.arrow_forward_rounded || Icons.chevron_right ||
        Icons.chevron_right_rounded || Icons.keyboard_arrow_right => symbols.chevronForward,
    Icons.cancel_outlined || Icons.cleaning_services_outlined || Icons.clear ||
        Icons.deselect => symbols.clear,
    Icons.close || Icons.close_rounded => symbols.close,
    Icons.stop || Icons.stop_rounded => symbols.close2,
    Icons.cloud_done_outlined || Icons.cloud_outlined ||
        Icons.cloud_queue_outlined || Icons.cloud_sync_rounded => symbols.cloudFill,
    Icons.discord_rounded || Icons.forum || Icons.forum_outlined => symbols.community,
    Icons.group_add_outlined || Icons.person || Icons.person_outline ||
        Icons.person_outline_rounded || Icons.person_rounded => symbols.contacts,
    Icons.badge || Icons.badge_outlined => symbols.contactsBook,
    Icons.account_circle_outlined || Icons.face || Icons.sentiment_satisfied => symbols.contactsCircle,
    Icons.code || Icons.code_outlined || Icons.code_rounded ||
        Icons.data_array_outlined || Icons.data_object ||
        Icons.data_object_outlined || Icons.javascript_outlined || Icons.terminal ||
        Icons.terminal_outlined || Icons.terminal_rounded => symbols.convertFile,
    Icons.content_copy || Icons.content_copy_rounded || Icons.copy ||
        Icons.copy_all_rounded || Icons.copy_outlined || Icons.copy_rounded ||
        Icons.file_copy || Icons.folder_copy_outlined ||
        Icons.folder_copy_rounded => symbols.copy,
    Icons.tag || Icons.tag_outlined || Icons.tag_rounded => symbols.coupon,
    Icons.post_add || Icons.add_comment_outlined || Icons.edit_note || Icons.edit_note_outlined ||
        Icons.edit_note_rounded || Icons.rate_review_outlined => symbols.create,
    Icons.content_cut => symbols.cut,
    Icons.delete || Icons.delete_outline || Icons.delete_outline_rounded ||
        Icons.delete_sweep || Icons.delete_sweep_outlined ||
        Icons.folder_delete_outlined => symbols.delete,
    Icons.cloud_download_outlined || Icons.download ||
        Icons.download_for_offline_outlined || Icons.download_outlined ||
        Icons.download_rounded || Icons.downloading_outlined ||
        Icons.downloading_rounded || Icons.file_download_outlined ||
        Icons.save_alt || Icons.vertical_align_bottom_outlined => symbols.download,
    Icons.build || Icons.build_outlined || Icons.edit || Icons.edit_outlined => symbols.edit,
    Icons.alternate_email_rounded || Icons.mail_outline_rounded => symbols.email,
    Icons.expand_less || Icons.expand_less_rounded || Icons.keyboard_arrow_up ||
        Icons.keyboard_arrow_up_rounded || Icons.unfold_less ||
        Icons.unfold_less_rounded || Icons.vertical_align_top => symbols.expandLess,
    Icons.arrow_drop_down || Icons.arrow_drop_down_rounded || Icons.expand_more ||
        Icons.expand_more_rounded || Icons.keyboard_arrow_down ||
        Icons.keyboard_arrow_down_rounded || Icons.keyboard_hide ||
        Icons.unfold_more || Icons.unfold_more_rounded => symbols.expandMore,
    Icons.favorite_border || Icons.favorite_border_rounded || Icons.star_border ||
        Icons.star_outline_rounded => symbols.favorites,
    Icons.favorite_rounded => symbols.favoritesFill,
    Icons.description || Icons.description_outlined || Icons.file_open_outlined ||
        Icons.insert_drive_file_outlined || Icons.picture_as_pdf_outlined ||
        Icons.receipt_long_outlined => symbols.file,
    Icons.drive_folder_upload_outlined => symbols.fileDownloads,
    Icons.filter_alt_off_outlined => symbols.filter,
    Icons.folder || Icons.folder_off_outlined || Icons.folder_outlined ||
        Icons.folder_special_outlined => symbols.folder,
    Icons.folder_open || Icons.folder_open_outlined || Icons.folder_open_rounded ||
        Icons.work_outline || Icons.work_outline_rounded => symbols.folderFill,
    Icons.arrow_outward_rounded || Icons.logout || Icons.logout_outlined ||
        Icons.logout_rounded || Icons.north_east_rounded || Icons.open_in_browser ||
        Icons.open_in_browser_outlined || Icons.open_in_new ||
        Icons.open_in_new_rounded => symbols.forward,
    Icons.apps_rounded || Icons.category_outlined ||
        Icons.dashboard || Icons.dashboard_customize_outlined || Icons.dashboard_outlined ||
        Icons.extension || Icons.extension_off_outlined ||
        Icons.extension_outlined || Icons.extension_rounded ||
        Icons.grid_view_outlined || Icons.widgets || Icons.widgets_outlined => symbols.gridView,
    Icons.device_unknown || Icons.help_outline_rounded => symbols.help,
    Icons.visibility_off => symbols.hide,
    Icons.home_outlined => MiuixIcons.extended.byName('home')!,
    Icons.view_agenda || Icons.view_agenda_outlined => symbols.horizontalSplit,
    Icons.broken_image_outlined || Icons.image || Icons.image_outlined ||
        Icons.no_photography_outlined => symbols.image,
    Icons.add_to_home_screen || Icons.move_to_inbox_outlined ||
        Icons.move_to_inbox_rounded || Icons.unarchive => symbols.import,
    Icons.info || Icons.info_outline || Icons.info_outline_rounded => symbols.info,
    Icons.cloud_off || Icons.cloud_off_outlined || Icons.cloud_off_rounded => symbols.insufficientCloudStorageSpace,
    Icons.inventory_2_outlined || Icons.layers_outlined || Icons.storage_outlined ||
        Icons.storage_rounded || Icons.workspaces_outline => symbols.layers,
    Icons.attach_file || Icons.attach_file_rounded || Icons.attachment ||
        Icons.link || Icons.link_off || Icons.link_off_outlined ||
        Icons.link_off_rounded || Icons.link_outlined || Icons.link_rounded => symbols.link,
    Icons.analytics || Icons.checklist_rounded || Icons.density_small_outlined ||
        Icons.format_list_numbered || Icons.list || Icons.list_alt || Icons.segment ||
        Icons.table_chart_outlined => symbols.listView,
    Icons.gps_fixed || Icons.location_on || Icons.location_on_outlined ||
        Icons.my_location_rounded || Icons.track_changes => symbols.location,
    Icons.key_outlined || Icons.lock || Icons.lock_outline ||
        Icons.lock_outline_rounded || Icons.lock_rounded => symbols.lock,
    Icons.done_all_rounded => symbols.markAllAsRead,
    Icons.check_circle || Icons.check_circle_outline ||
        Icons.check_circle_outline_rounded || Icons.check_circle_rounded ||
        Icons.toggle_on_outlined => symbols.markAsRead,
    Icons.radio_button_unchecked || Icons.radio_button_unchecked_rounded ||
        Icons.toggle_off_outlined => symbols.markAsUnread,
    Icons.cookie_outlined || Icons.developer_board_outlined || Icons.dns_outlined ||
        Icons.memory || Icons.memory_outlined || Icons.memory_rounded => symbols.memoryFunction,
    Icons.keyboard || Icons.keyboard_outlined || Icons.menu => symbols.menu,
    Icons.commit_outlined => symbols.merge,
    Icons.chat_bubble_outline || Icons.chat_bubble_outline_rounded ||
        Icons.chat_outlined || Icons.comment_outlined => symbols.messages,
    Icons.mic || Icons.mic_none_outlined || Icons.mic_none_rounded ||
        Icons.mic_outlined => symbols.mic,
    Icons.mic_off => symbols.micSlash,
    Icons.account_tree || Icons.account_tree_outlined || Icons.alt_route ||
        Icons.call_split_outlined || Icons.call_split_rounded ||
        Icons.hub_outlined || Icons.route_outlined || Icons.route_rounded => symbols.mindMap,
    Icons.slideshow_outlined => symbols.miniDrama,
    Icons.calendar_month || Icons.calendar_today_outlined ||
        Icons.date_range_outlined || Icons.edit_calendar ||
        Icons.event_available_outlined => symbols.months,
    Icons.drag_indicator || Icons.more || Icons.more_horiz ||
        Icons.more_horiz_rounded || Icons.more_vert || Icons.more_vert_outlined ||
        Icons.more_vert_rounded => symbols.more,
    Icons.circle || Icons.circle_outlined || Icons.pending_outlined => symbols.moreCircle,
    Icons.drive_file_move_outlined => symbols.moveFile,
    Icons.movie_creation_outlined || Icons.video_file_outlined ||
        Icons.videocam_outlined => symbols.movie,
    Icons.audio_file_outlined || Icons.graphic_eq || Icons.graphic_eq_outlined ||
        Icons.music_note || Icons.piano_outlined => symbols.music,
    Icons.article_outlined || Icons.notes || Icons.notes_outlined ||
        Icons.summarize => symbols.notes,
    Icons.fact_check_outlined => symbols.notesFill,
    Icons.notifications_active_outlined || Icons.notifications_none_rounded ||
        Icons.notifications_outlined => symbols.notifications,
    Icons.check || Icons.check_rounded || Icons.done ||
        Icons.radio_button_checked => symbols.ok,
    Icons.content_paste || Icons.content_paste_go_rounded => symbols.paste,
    Icons.pause || Icons.pause_circle_outline ||
        Icons.pause_circle_outline_rounded || Icons.pause_rounded => symbols.pause,
    Icons.android_rounded || Icons.phone_iphone_rounded ||
        Icons.smartphone_outlined => symbols.phone,
    Icons.camera_alt || Icons.photo_camera_outlined => symbols.photos,
    Icons.push_pin || Icons.push_pin_outlined || Icons.push_pin_rounded => symbols.pin,
    Icons.play_arrow || Icons.play_arrow_outlined || Icons.play_arrow_rounded ||
        Icons.play_circle || Icons.play_circle_outline || Icons.play_circle_outline_rounded ||
        Icons.smart_display_outlined => symbols.play,
    Icons.ads_click || Icons.pan_tool_outlined || Icons.touch_app_outlined => symbols.promotions,
    Icons.font_download_outlined || Icons.format_size_outlined ||
        Icons.text_fields_outlined || Icons.text_fields_rounded || Icons.title => symbols.read,
    Icons.history || Icons.history_outlined || Icons.history_rounded ||
        Icons.pending_actions_outlined || Icons.restore || Icons.restore_outlined ||
        Icons.restore_rounded || Icons.schedule || Icons.schedule_outlined ||
        Icons.schedule_rounded => symbols.recent,
    Icons.analytics_outlined || Icons.data_usage_outlined ||
        Icons.query_stats_outlined || Icons.show_chart_rounded ||
        Icons.speed_outlined || Icons.speed_rounded => symbols.recording,
    Icons.redo => symbols.redo,
    Icons.cached_outlined || Icons.loop || Icons.loop_rounded || Icons.refresh ||
        Icons.refresh_outlined || Icons.refresh_rounded || Icons.repeat_outlined ||
        Icons.sync || Icons.sync_rounded => symbols.refresh,
    Icons.remove || Icons.remove_circle_outline ||
        Icons.remove_circle_outline_rounded || Icons.remove_rounded ||
        Icons.space_bar || Icons.space_bar_outlined => symbols.remove,
    Icons.person_off_outlined || Icons.person_remove_outlined => symbols.removeContact,
    Icons.swap_horiz_rounded || Icons.swipe || Icons.swipe_outlined => symbols.replace,
    Icons.keyboard_return_rounded || Icons.reply || Icons.reply_rounded => symbols.reply,
    Icons.error || Icons.error_outline || Icons.error_outline_rounded ||
        Icons.error_rounded || Icons.report_gmailerrorred_rounded ||
        Icons.warning_amber_outlined || Icons.warning_amber_rounded => symbols.report,
    Icons.restart_alt || Icons.restart_alt_rounded => symbols.reset,
    Icons.bolt_outlined || Icons.flash_on_rounded ||
        Icons.local_fire_department_outlined || Icons.offline_bolt_outlined => symbols.rocket,
    Icons.save || Icons.save_outlined => symbols.save,
    Icons.control_camera || Icons.crop_free_outlined || Icons.qr_code_rounded ||
        Icons.qr_code_scanner_rounded => symbols.scan,
    Icons.aspect_ratio_outlined || Icons.crop_square_outlined || Icons.fit_screen ||
        Icons.fullscreen || Icons.open_in_full || Icons.open_in_full_rounded ||
        Icons.screenshot || Icons.screenshot_monitor ||
        Icons.screenshot_monitor_outlined || Icons.screenshot_outlined ||
        Icons.zoom_out_map_outlined || Icons.zoom_out_map_rounded => symbols.screenCapture,
    Icons.computer_outlined || Icons.desktop_windows ||
        Icons.desktop_windows_outlined || Icons.devices || Icons.devices_other ||
        Icons.devices_other_outlined || Icons.devices_other_rounded ||
        Icons.devices_outlined || Icons.devices_rounded ||
        Icons.laptop_mac_rounded || Icons.laptop_outlined ||
        Icons.laptop_windows_rounded || Icons.monitor_outlined => symbols.screenMirroring,
    Icons.manage_search_rounded || Icons.search || Icons.search_rounded => symbols.search,
    Icons.wifi_find_rounded => symbols.searchDevice,
    Icons.rule_outlined || Icons.select_all => symbols.selectAll,
    Icons.arrow_circle_up_outlined || Icons.arrow_circle_up_rounded ||
        Icons.arrow_upward || Icons.arrow_upward_rounded || Icons.send => symbols.send,
    Icons.settings_input_component_outlined || Icons.settings_outlined => symbols.settings,
    Icons.ios_share || Icons.ios_share_rounded || Icons.share_outlined => symbols.share,
    Icons.videocam_off_outlined => symbols.shortVideo,
    Icons.preview_outlined || Icons.visibility_outlined => symbols.show,
    Icons.view_sidebar_outlined => symbols.sidebar,
    Icons.sort_rounded => symbols.sort,
    Icons.star || Icons.star_rounded || Icons.workspace_premium_outlined => symbols.starred,
    Icons.hourglass_top_outlined || Icons.hourglass_top_rounded || Icons.speed => symbols.stopwatch,
    Icons.store_outlined || Icons.storefront_outlined => symbols.store,
    Icons.assignment || Icons.task || Icons.task_alt => symbols.tasks,
    Icons.blur_on_outlined || Icons.brightness_6_outlined ||
        Icons.brightness_auto_outlined || Icons.color_lens_outlined ||
        Icons.format_color_fill_outlined || Icons.light_mode ||
        Icons.light_mode_outlined || Icons.opacity_outlined ||
        Icons.palette || Icons.palette_outlined || Icons.rounded_corner_outlined ||
        Icons.style_outlined => symbols.theme,
    Icons.timer_outlined => symbols.timer,
    Icons.language || Icons.language_rounded || Icons.translate || Icons.translate_outlined ||
        Icons.translate_rounded => symbols.translate,
    Icons.crop_outlined || Icons.straighten_outlined => symbols.trim,
    Icons.tune || Icons.tune_outlined || Icons.tune_rounded => symbols.tune,
    Icons.undo || Icons.undo_rounded => symbols.undo,
    Icons.key_off_rounded || Icons.lock_open || Icons.lock_open_outlined ||
        Icons.lock_open_rounded => symbols.unlock,
    Icons.new_releases_outlined || Icons.system_update_alt ||
        Icons.system_update_alt_rounded || Icons.update => symbols.update,
    Icons.cloud_upload || Icons.cloud_upload_outlined ||
        Icons.file_upload || Icons.file_upload_outlined || Icons.publish_rounded => symbols.uploadCloud,
    Icons.view_column => symbols.verticalSplit,
    Icons.music_off || Icons.volume_off_outlined => symbols.volumeOff,
    Icons.volume_up || Icons.volume_up_outlined => symbols.volumeUp,
    Icons.http_rounded || Icons.public || Icons.public_outlined ||
        Icons.public_rounded || Icons.travel_explore ||
        Icons.travel_explore_outlined || Icons.web || Icons.web_asset_outlined => symbols.worldClock,
    Icons.fullscreen_exit || Icons.zoom_out || Icons.zoom_out_outlined => symbols.zoomOut,
    _ => symbols.gridView,
  };
}

// Plugin commands without a matching symbol in the bundled OS4 set.
final _paw = MiuixVectorIcon(
  name: 'paw',
  viewport: const Size.square(24),
  intrinsicSize: const Size.square(24),
  paths: [
    MiuixVectorPath(
      build: () => Path()
        ..addOval(const Rect.fromLTWH(2, 8, 4, 5.5))
        ..addOval(const Rect.fromLTWH(6.5, 3, 4.5, 6))
        ..addOval(const Rect.fromLTWH(13, 3, 4.5, 6))
        ..addOval(const Rect.fromLTWH(18, 8, 4, 5.5))
        ..moveTo(12, 11)
        ..cubicTo(8, 11, 2, 20, 8, 21)
        ..quadraticBezierTo(12, 20, 16, 21)
        ..cubicTo(22, 20, 16, 11, 12, 11)
        ..close(),
    ),
  ],
);

final _gamepad = MiuixVectorIcon(
  name: 'gamepad',
  viewport: const Size.square(24),
  intrinsicSize: const Size.square(24),
  paths: [
    MiuixVectorPath(
      style: PaintingStyle.stroke,
      strokeWidth: 1.9,
      strokeCap: StrokeCap.round,
      build: () => Path()
        ..moveTo(8, 6)
        ..lineTo(16, 6)
        ..cubicTo(21, 6, 21, 12, 22, 16)
        ..cubicTo(22.5, 20, 19, 21, 15.5, 16)
        ..lineTo(8.5, 16)
        ..cubicTo(5, 21, 1.5, 20, 2, 16)
        ..cubicTo(3, 12, 3, 6, 8, 6)
        ..close()
        ..moveTo(6, 11)
        ..lineTo(10, 11)
        ..moveTo(8, 9)
        ..lineTo(8, 13),
    ),
    MiuixVectorPath(
      build: () => Path()
        ..addOval(const Rect.fromLTWH(14, 11, 2.2, 2.2))
        ..addOval(const Rect.fromLTWH(16.5, 8.5, 2.2, 2.2)),
    ),
  ],
);
