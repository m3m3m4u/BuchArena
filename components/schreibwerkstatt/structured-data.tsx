import { serializeStructuredData, type StructuredData as StructuredDataValue } from "@/lib/schreibwerkstatt/domain/structured-data";

export function StructuredData({ data }: { data: StructuredDataValue }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(data) }} />;
}
