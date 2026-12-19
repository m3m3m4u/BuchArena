import type { ReactNode } from "react";
import type { Metadata } from "next";
import { ConfirmationProvider } from "@/components/schreibwerkstatt/confirmation-overlay";
import "./schreibwerkstatt.css";

export const metadata: Metadata = {
  title: {
    default: "Schreibwerkstatt – Onlinekurse",
    template: "%s | Schreibwerkstatt | BuchArena",
  },
  description:
    "Entdecke Onlinekurse von Autorinnen, Autoren und Creators auf BuchArena oder erstelle und veröffentliche deinen eigenen Kurs.",
};

export default function SchreibwerkstattLayout({ children }: { children: ReactNode }) {
  return (
    <div className="sw-scope">
      <ConfirmationProvider>{children}</ConfirmationProvider>
    </div>
  );
}
