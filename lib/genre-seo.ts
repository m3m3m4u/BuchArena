import type { Genre } from "@/lib/genres";

const GENRE_INTROS: Partial<Record<Genre, string>> = {
  "Fantasy": "Entdecke Fantasy-Romane unabhängiger und bekannter Autorinnen und Autoren – von magischen Welten über epische Abenteuer bis hin zu modernen Geheimnissen.",
  "Fantasy – High Fantasy": "Tauche ein in komplexe Welten voller Magie, fremder Völker und großer Konflikte – entdecke ausgewählte High-Fantasy-Bücher auf BuchArena.",
  "Fantasy – Urban Fantasy": "Magie mitten in unserer Welt: Entdecke Urban-Fantasy-Romane über verborgene Gesellschaften, übernatürliche Wesen und düstere Großstadtabenteuer.",
  "Fantasy – Dark Fantasy": "Düstere Atmosphäre, moralisch graue Figuren und beklemmende Magie – stöbere durch aktuelle Dark-Fantasy-Bücher auf BuchArena.",
  "Romantasy": "Leidenschaftliche Liebesgeschichten treffen auf magische Welten und gefährliche Intrigen – finde passende Romantasy-Empfehlungen in unserem Katalog.",
  "Krimi": "Spannende Ermittlungen, rätselhafte Fälle und überraschende Wendungen: Entdecke Krimis aus der deutschsprachigen Buch-Community.",
  "Krimi / Thriller": "Hochspannung von der ersten bis zur letzten Seite – stöbere durch packende Krimis und Thriller auf BuchArena.",
  "Thriller": "Nervenkitzel, Zeitdruck und unerwartete Abgründe: Entdecke ausgewählte Thriller für lange Leseabende.",
  "Psychothriller": "Verstörende Geheimnisse, trügerische Wahrnehmungen und psychologische Spannung – finde mitreißende Psychothriller im BuchArena-Katalog.",
  "Cozy Mystery": "Charmante Schauplätze, schrullige Figuren und knifflige Rätsel ohne unnötige Härte – entdecke beliebte Cozy-Mystery-Bücher.",
  "Detektivroman": "Scharfsinnige Ermittler, versteckte Hinweise und klassische Spurensuche – stöbere in unseren Detektivromanen.",
  "Liebesroman / Romance": "Große Gefühle, knisternde Begegnungen und unvergessliche Beziehungen – entdecke Liebesromane auf BuchArena.",
  "Dark Romance": "Intensive, düstere Liebesgeschichten voller Leidenschaft, Konflikte und starker Emotionen.",
  "New Adult": "Geschichten über Aufbruch, erste große Entscheidungen und intensive Gefühle – entdecke aktuelle New-Adult-Romane.",
  "Young Adult": "Mitreißende Romane für Jugendliche und junge Erwachsene über Freundschaft, Identität, Liebe und große Abenteuer.",
  "Historischer Roman": "Vergangene Epochen lebendig erzählt: Entdecke sorgfältig recherchierte historische Romane und Familiengeschichten aus verschiedenen Jahrhunderten.",
  "Contemporary / Gegenwartsliteratur": "Geschichten mitten aus dem Leben – entdecke zeitgenössische Romane und Gegenwartsliteratur über Beziehungen, Gesellschaft und Wandel.",
  "Familienroman": "Generationenübergreifende Schicksale, Geheimnisse und starker Zusammenhalt – stöbere durch berührende Familienromane.",
  "Gesellschaftsroman": "Kluge Beobachtungen unserer Zeit, soziale Spannungen und vielschichtige Figuren in ausgewählten Gesellschaftsromanen.",
  "Drama": "Intensive Konflikte, bewegende Schicksale und tiefgründige Charaktere – entdecke eindrucksvolle Dramen im BuchArena-Katalog.",
  "Klassiker": "Zeitlose Meisterwerke der Literaturgeschichte – entdecke literarische Klassiker mit Inhaltsangaben und Hintergrundinfos auf BuchArena.",
  "Science-Fiction": "Ferne Galaxien, künstliche Intelligenz und Zukunftsvisionen: Stöbere durch vielseitige Science-Fiction-Bücher auf BuchArena.",
  "Dystopie": "Düstere Zukunftsentwürfe, Überwachung und mutiger Widerstand – entdecke packende Dystopien im Katalog.",
  "Horror": "Gänsehaut, unheimliche Phänomene und dunkle Albträume – finde schaurige Horror-Bücher und Erzählungen.",
  "Abenteuer": "Ferne Länder, gefährliche Reisen und mutige Heldinnen und Helden – entdecke mitreißende Abenteuerbücher.",
  "Humor / Satire": "Pointierte Gesellschaftskritik, schlagfertige Dialoge und beste Unterhaltung – stöbere in humorvollen Büchern und Satiren.",
  "Kurzgeschichten": "Kompakte Lesemomente voller Ideenreichtum und Pointe – entdecke Kurzgeschichten und Erzählbände unabhängiger und etablierter Autoren.",
  "Kinderbuch (ab 2)": "Liebevoll gestaltete Vorlese- und Bilderbücher für die Kleinsten ab 2 Jahren – zum gemeinsamen Entdecken und Staunen.",
  "Kinderbuch (ab 6)": "Spannende Erstlesegeschichten und fantasievolle Abenteuer für Kinder ab 6 Jahren zum Vorlesen und Selberlesen.",
  "Kinderbuch (ab 8)": "Mitreißende Kinderbücher ab 8 Jahren voller Freundschaft, Magie, Rätsel und unvergesslicher Abenteuer.",
  "Jugendbuch (ab 12)": "Packende Geschichten für Jugendliche ab 12 Jahren – von Fantasy und Spannung bis zu Alltagsthemen.",
  "Biografie / Autobiografie": "Wahre Lebensgeschichten, persönliche Erinnerungen und bewegende Porträts – entdecke Biografien und Autobiografien auf BuchArena.",
  "Sachbuch": "Fundiertes Wissen, neue Perspektiven und verständliche Erklärungen – stöbere durch ausgewählte Sachbücher im Katalog.",
  "Sachbuch – Geschichte": "Historische Zusammenhänge, Epochen und prägende Ereignisse anschaulich erklärt – entdecke Geschichts-Sachbücher.",
  "Sachbuch – Naturwissenschaft": "Spannende Einblicke in Natur, Physik, Biologie und Forschung – entdecke naturwissenschaftliche Sachbücher.",
  "Sachbuch – Politik / Gesellschaft": "Analysen, Debatten und Hintergründe zu aktuellen politischen und gesellschaftlichen Fragen.",
  "Sachbuch – Psychologie": "Verständliche Einblicke in Verhalten, Emotionen, Beziehungen und mentale Gesundheit.",
  "Sachbuch – Sprache / Kultur": "Bücher über Literatur, Kunst, Sprachen und kulturelle Entwicklungen – entdecke kulturelle Sachbücher auf BuchArena.",
  "Sachbuch – Technologie / IT": "Praxisnahe Fach- und Sachbücher rund um Digitalisierung, Software, KI und moderne Technik.",
  "Sachbuch – Wirtschaft / Finanzen": "Fundierte Bücher zu Wirtschaft, Unternehmertum, Geldanlage und Arbeitswelt.",
  "Ratgeber / Selbsthilfe": "Konkrete Impulse und praxisnahe Tipps für Alltag, Persönlichkeitsentwicklung, Gesundheit und Beruf.",
  "Philosophie": "Große Fragen des Denkens, Ethik und Lebensweisheit – entdecke philosophische Werke und Einführungen.",
  "Gedichte / Lyrik": "Sprachkunst, Rhythmus und Emotionen in Versen – entdecke Gedichtbände und moderne Lyrik auf BuchArena.",
  "Mystery": "Unerklärliche Vorkommnisse, dunkle Geheimnisse und rätselhafte Spuren – stöbere in unseren Mystery-Büchern.",
  "Queere Literatur": "Vielfältige Stimmen und Geschichten rund um queeres Leben, Liebe und Identität – entdecke queere Literatur auf BuchArena.",
};

export function getGenreIntro(genre: Genre): string {
  return (
    GENRE_INTROS[genre] ??
    `Entdecke ausgewählte Bücher aus dem Genre ${genre} auf BuchArena – mit Inhaltsbeschreibungen, Leseproben und direkten Autorenprofilen.`
  );
}

export function getGenreMetaDescription(genre: Genre, total: number): string {
  const countPrefix = total > 0 ? `${total} ${total === 1 ? "Buch" : "Bücher"} im Genre ${genre}` : `Bücher im Genre ${genre}`;
  const candidate = `${countPrefix} auf BuchArena entdecken: Inhaltsangaben, Leseproben, Autorenprofile und Empfehlungen.`;
  return candidate.length <= 160 ? candidate : candidate.slice(0, 157) + "…";
}
