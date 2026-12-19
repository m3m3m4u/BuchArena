import type { DurationEstimate } from "@/lib/schreibwerkstatt/domain/course-duration";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { Icon } from "./icon";

export function CourseDuration({ estimate, labels }: { estimate?: DurationEstimate; labels: Dictionary["catalog"] }) {
  if (!estimate || estimate.minutes <= 0) return null;
  const hours = Math.floor(estimate.minutes / 60);
  const minutes = estimate.minutes % 60;
  const duration = hours
    ? minutes
      ? labels.durationHoursMinutes.replace("{hours}", String(hours)).replace("{minutes}", String(minutes))
      : labels.durationHours.replace("{hours}", String(hours))
    : labels.durationMinutes.replace("{minutes}", String(minutes));
  const text = labels.estimatedDuration.replace("{duration}", duration);
  return (
    <span
      className="course-duration"
      aria-label={`${labels.durationLabel}: ${text}`}
      title={`${labels.durationCalculation}${estimate.unknownVideos ? ` ${labels.durationFallback}` : ""}`}
    >
      <Icon name="clock" />
      {text}
    </span>
  );
}
