// ignore_for_file: file_names

import 'package:operit_ui/edition_controls.dart';
import 'package:flutter/material.dart';
import 'package:flutter_miuix/miuix.dart';
import 'package:operit2/l10n/AppLocalization.dart';

import '../../core/proxy/generated/CoreProxyModels.g.dart' show ChatHistoryListItem;
import 'MiuixHome.dart';

/// A flat inbox over the same live history as the workspace tree.
class MiuixConversationList extends StatelessWidget {
  const MiuixConversationList({
    super.key,
    required this.histories,
    required this.streaming,
    required this.search,
    required this.scroll,
    required this.loading,
    required this.error,
    required this.onReload,
    required this.onMenu,
    required this.onNew,
    required this.onOpen,
    required this.onActions,
  });

  final List<ChatHistoryListItem> histories;
  final Set<String> streaming;
  final TextEditingController search;
  final ScrollController scroll;
  final bool loading;
  final String? error;
  final VoidCallback onReload, onMenu, onNew;
  final ValueChanged<ChatHistoryListItem> onOpen, onActions;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = MiuixTheme.of(context);
    final query = search.text.trim().toLowerCase();
    final chats = histories.where((chat) {
      return query.isEmpty || chat.title.toLowerCase().contains(query) ||
          (chat.workspaceName?.toLowerCase().contains(query) ?? false) ||
          (chat.group?.toLowerCase().contains(query) ?? false);
    }).toList()..sort((a, b) {
      if (a.pinned != b.pinned) return a.pinned ? -1 : 1;
      final time = (int.tryParse(b.updatedAt) ?? 0)
          .compareTo(int.tryParse(a.updatedAt) ?? 0);
      return time != 0 ? time : a.id.compareTo(b.id);
    });
    return Column(
      children: [
        MiuixPageHeader(
          title: Text(
            l10n.conversationListTitle,
            style: theme.textStyles.title2.copyWith(color: theme.colors.onBackground),
            overflow: TextOverflow.ellipsis,
          ),
          showBack: false,
          onLeading: onMenu,
          actions: [
            MiuixGlassIconButton(
              tooltip: l10n.conversationListNewChat,
              onPressed: loading ? null : onNew,
              child: MiuixIcon(vector: MiuixIcons.os4.add),
            ),
          ],
        ),
        Expanded(
          child: CustomScrollView(
            controller: scroll,
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            slivers: [
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 2, 16, 12),
                sliver: SliverToBoxAdapter(
                  child: MiuixTextField(
                    controller: search,
                    label: l10n.uiDrawerContentDesktopHintText,
                    useLabelAsPlaceholder: true,
                    singleLine: true,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => FocusScope.of(context).unfocus(),
                    cornerRadius: 20,
                    insideMargin: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    leadingIcon: MiuixIcon(vector: MiuixIcons.os4.search, size: 20),
                    trailingIcon: search.text.isEmpty ? null : EditionIconButton(
                      tooltip: MaterialLocalizations.of(context).clearButtonTooltip,
                      onPressed: search.clear,
                      icon: MiuixIcon(vector: MiuixIcons.os4.close, size: 18),
                    ),
                  ),
                ),
              ),
              if (error != null)
                SliverToBoxAdapter(
                  child: MiuixBasicComponent(
                    title: l10n.retry,
                    summary: error,
                    onClick: onReload,
                  ),
                ),
              if (chats.isEmpty && error == null)
                SliverFillRemaining(
                  hasScrollBody: false,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: MiuixHome.bottomClearance),
                    child: Center(
                      child: loading
                          ? const MiuixInfiniteProgressIndicator()
                          : Text(query.isEmpty ? l10n.uiDrawerContentText2 : l10n.uiDrawerContentText),
                    ),
                  ),
                )
              else
                SliverPadding(
                  padding: const EdgeInsets.only(bottom: MiuixHome.bottomClearance),
                  sliver: SliverList.builder(
                    itemCount: chats.length,
                    itemBuilder: (context, index) {
                      final chat = chats[index];
                      return _ChatRow(
                        key: ValueKey(chat.id),
                        chat: chat,
                        streaming: streaming.contains(chat.id),
                        onOpen: () {
                          FocusScope.of(context).unfocus();
                          onOpen(chat);
                        },
                        onActions: () => onActions(chat),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _ChatRow extends StatelessWidget {
  const _ChatRow({
    super.key,
    required this.chat,
    required this.streaming,
    required this.onOpen,
    required this.onActions,
  });

  final ChatHistoryListItem chat;
  final bool streaming;
  final VoidCallback onOpen, onActions;

  String _time(BuildContext context) {
    final millis = int.tryParse(chat.updatedAt);
    if (millis == null || millis <= 0 || millis > 8640000000000000) return '';
    final date = DateTime.fromMillisecondsSinceEpoch(millis);
    final now = DateTime.now();
    final local = MaterialLocalizations.of(context);
    if (DateUtils.isSameDay(date, now)) return TimeOfDay.fromDateTime(date).format(context);
    return date.year == now.year ? local.formatShortMonthDay(date) : local.formatCompactDate(date);
  }

  @override
  Widget build(BuildContext context) {
    final theme = MiuixTheme.of(context);
    final colors = theme.colors;
    final l10n = context.l10n;
    final name = chat.title.trim();
    final title = name.isEmpty || name == 'New Chat' ? l10n.conversationListNewChat : name;
    final workspace = chat.workspaceName?.trim() ?? '';
    final summary = [
      if (streaming) l10n.processingMessage,
      if (workspace.isNotEmpty) workspace,
      l10n.conversationListMessageCount(chat.messageCount),
    ].join(' · ');
    final tint = Colors.primaries[chat.id.hashCode % Colors.primaries.length];
    final muted = colors.onSurfaceVariantSummary;
    return MiuixCard(
      cornerRadius: 0,
      colors: MiuixCardColors(
        color: chat.pinned ? Color.alphaBlend(colors.primary.withValues(alpha: .055), colors.surface) : colors.surface,
        contentColor: colors.onSurface,
      ),
      insideMargin: const EdgeInsets.symmetric(horizontal: 16),
      onPressed: onOpen,
      onLongPress: onActions,
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              color: tint.withValues(alpha: .14),
            ),
            child: streaming
                ? MiuixInfiniteProgressIndicator(size: 24, color: colors.primary)
                : Text(
                    (workspace.isEmpty ? title : workspace).characters.first.toUpperCase(),
                    maxLines: 1,
                    style: theme.textStyles.title3.copyWith(
                      color: theme.brightness == Brightness.dark ? tint.shade200 : tint.shade800,
                    ),
                  ),
          ),
          const SizedBox(width: 13),
          Expanded(
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 14),
              decoration: BoxDecoration(border: Border(bottom: BorderSide(color: colors.dividerLine, width: .5))),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: theme.textStyles.body1.copyWith(color: colors.onSurface, fontWeight: FontWeight.w600))),
                    const SizedBox(width: 10),
                    Text(_time(context), style: theme.textStyles.footnote2.copyWith(color: muted)),
                  ]),
                  const SizedBox(height: 5),
                  Row(children: [
                    Expanded(child: Text(summary, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: theme.textStyles.footnote1.copyWith(color: streaming ? colors.primary : muted))),
                    if (chat.locked) MiuixIcon(vector: MiuixIcons.os4.lock, size: 15, tint: muted, contentDescription: l10n.lock),
                    if (chat.pinned) MiuixIcon(vector: MiuixIcons.os4.pin, size: 15, tint: colors.primary, contentDescription: l10n.pin),
                  ]),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
