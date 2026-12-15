import 'package:flutter/material.dart';
import 'package:flutter_miuix/miuix.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/common/icons/MaterialIconNameResolver.dart';
import 'package:operit2/ui/common/markdown/MarkdownSelectionArea.dart';
import 'package:operit_ui/edition_controls.dart';

void main() {
  testWidgets('Markdown selection uses the active edition toolbar', (tester) async {
    await tester.pumpWidget(
      const EditionApp(
        home: EditionScaffold(
          body: Center(child: MarkdownSelectionArea(child: Text('selection'))),
        ),
      ),
    );
    if (usesMiuixControls) {
      expect(find.byType(MaterialApp), findsNothing);
      expect(find.byType(Scaffold), findsNothing);
      expect(find.byType(MiuixScaffold), findsOneWidget);
    }

    await tester.longPress(find.text('selection'));
    await tester.pumpAndSettle();
    expect(
      find.byType(MiuixSelectionToolbar),
      usesMiuixControls ? findsOneWidget : findsNothing,
    );
    expect(
      find.byType(AdaptiveTextSelectionToolbar),
      usesMiuixControls ? findsNothing : findsOneWidget,
    );
  });

  test('plugin commands keep distinct vectors after name resolution', () {
    final commands = ['PlayCircle', 'MusicNote', 'SportsEsports', 'Pets'];
    final vectors = commands
        .map(MaterialIconNameResolver.resolve)
        .map(editionVector)
        .map((vector) => vector.name)
        .toSet();
    expect(vectors, hasLength(commands.length));
    expect(vectors, isNot(contains(MiuixIcons.os4.gridView.name)));
  });
}
