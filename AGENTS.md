# Orientierung für Entwickler und KI-Assistenten

- Die zentrale Liste der noch einzubauenden Bücher liegt im Projektstamm: [BUCHLISTE.md](./BUCHLISTE.md). Vor Arbeiten am Buchkatalog lesen und während der Arbeit aktuell halten.
- Neue Buchvorschläge, Recherche, Zuständigkeit und Importstatus dort pflegen. Keine zweite unabhängige Aufgabenliste für Bücher anlegen.
- Vor einem Import mit dem aktuellen Datenbankbestand abgleichen. Die in der Buchliste verlinkte Katalogübersicht ist nur ein gespeicherter Stand und kein Nachweis des aktuellen Live-Bestands.
- Für neue Katalogeinträge den [geprüften Importer](./scripts/import-reviewed-buchliste.mjs) verwenden. Eine Inhaltsbeschreibung muss erklären, worum es in diesem Buch geht; Katalogvermerke oder Schlagwortlisten sind kein Ersatz.
- Autoren und Mitautoren auch über ältere Namensfelder abgleichen. Bei mehreren Profiltreffern oder einem persönlichen Konto die Identität prüfen und den Benutzernamen ausdrücklich zuordnen, statt ein weiteres Profil anzulegen.
- Ein Buch erst als `Eingebaut` markieren, wenn der Datensatz gespeichert und die Buchdetailseite geprüft ist. Buch-ID/URL und Prüfdatum in der Liste ergänzen.

Weitere Projektinformationen: [README.md](./README.md).

## Reddit-Buchvideos planen und veröffentlichen

- Als Videoquelle den Ordner `fertige Videos` verwenden. Für den aktuellen Planungslauf nur direkte Unterordner berücksichtigen, deren Name nicht mit einer Zahl beginnt. Pro Buch eine MP4 ohne `short` im Dateinamen wählen; wenn mehrere Nicht-Short-Dateien vorhanden sind, die normale Datei mit dem Buch-/Ordnernamen bevorzugen und Varianten wie `_komplett` nur verwenden, wenn keine normale Datei vorhanden ist.
- Titel und Inhaltsideen aus `Übersicht - Texte und Videos.xlsm` übernehmen und für Reddit knapp, natürlich und spoilerarm formulieren. Buch, Autor und Video vor dem Entwurf gegenprüfen.
- Für jeden Beitrag zuerst die aktuelle BuchArena-Detailseite im Live-Katalog suchen und Titel sowie Autor abgleichen. Wenn es keine passende Buchdetailseite gibt, nach einem passenden Autor*innenprofil suchen und dieses verlinken; wenn auch kein passendes Profil existiert, auf `https://bucharena.org/buecher` verlinken. Ein fehlender Buchdatensatz ist kein Grund, den Post auszulassen. Gespeicherte Reddit-Links in der Tabelle sind kein Ersatz für den BuchArena-Link.
- Wenn in der Excel-Übersicht eine YouTube-Lang- oder Kurz-URL eingetragen ist, diese verwenden. Sind die Felder leer, im öffentlichen YouTube-Kanal `https://www.youtube.com/channel/UClRXr_luGtkJwoVK2N-pWHQ/` nach exaktem Buchtitel und Autor*in suchen. Für ausgewählte Nicht-Short-Videos eine passende Langvideo-URL (`/watch?v=...`) bevorzugen; keinen thematisch unpassenden oder nur als Short vorhandenen Link einsetzen. YouTube-Links sind Links, keine Reddit-Medienuploads, und können in Reddit-Textentwürfen gespeichert werden.
- Pro Buch genau ein passendes Sub auswählen, nicht automatisch in alle drei posten: `r/BuchTippsJugendliche` für ausdrücklich an Kinder/Jugendliche gerichtete Bücher; `r/buchempfehlungen` als Standard für allgemeine und erwachsene Buchempfehlungen; `r/wortmagie` für leser- und literaturorientierte Beiträge, wenn das Buch oder der Aufhänger zu einer passenden Lese-/Literaturdiskussion einlädt. Bei Grenzfällen Zielgruppe und Community-Beschreibung/Regeln prüfen.
- Veröffentlichungsplan: höchstens ein Beitrag pro Tag über die jeweils passendste Community; dasselbe Video nicht zusätzlich crossposten, außer es wird ausdrücklich gewünscht. Vor Veröffentlichung pro Sub die aktuellen Regeln und sichtbaren Einschränkungen prüfen.
- Erst veröffentlichen, wenn der Nutzer es ausdrücklich beauftragt hat. Nach dem Posten Beitragsseite, Text, Video und BuchArena-Link prüfen. Falls Reddit das Video noch verarbeitet (z. B. 0:00 oder „Wird bearbeitet“), den Upload als veröffentlicht, die Medienverarbeitung aber als noch nicht bestätigt melden.
- Reddit kann diese MP4-Beiträge nicht zeitgesteuert einplanen; außerdem speichern Reddit-Entwürfe keine Medien. Entwürfe können Titel, Text und BuchArena-Link enthalten; die ausgewählte MP4 muss beim späteren Veröffentlichen erneut angehängt werden.
