"use client";

import Link from "next/link";
import type { AdminUserRow, AdminCourseRow, AdminSaleRow } from "@/lib/schreibwerkstatt/domain/admin";

export const adminEuro = (cents: number | null) => cents === null ? "Nicht erfasst" : new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(cents / 100);
const date = (value: string) => new Date(value).toLocaleString("de-AT");
const statuses: Record<string, string> = { paid: "Bezahlt", pending: "Ausstehend", refunded: "Erstattet", cancelled: "Storniert", not_applicable: "Nicht zutreffend", published: "Veröffentlicht", draft: "Entwurf", archived: "Zurückgezogen" };
export type AdminAction = { kind: "user" | "creator" | "course"; id: string; name: string; disabled: boolean; version: number; creatorEnabled?: boolean; source?: "workshop" | "normalized" };

export function AdminUsersTable({ users, busy, onAction }: { users: AdminUserRow[]; busy: boolean; onAction: (action: AdminAction) => void; }) {
  return (
    <table className="admin-table">
      <thead>
        <tr><th scope="col">Nutzer</th><th scope="col">Rollen</th><th scope="col">Registriert</th><th scope="col">Status</th><th scope="col">Aktionen</th></tr>
      </thead>
      <tbody>
        {users.map(user => (
          <tr key={user.id}>
            <th scope="row">{user.name}<small>{user.email}</small></th>
            <td>{user.roles.map(role => role === "admin" ? "Admin" : role === "creator" ? "Creator" : "Nutzer").join(", ")}</td>
            <td>{date(user.createdAt)}</td>
            <td>{user.disabled ? "Deaktiviert" : "Aktiv"}</td>
            <td>
              <div className="admin-row-actions">
                {user.roles.includes("admin") ? <span className="muted">Geschütztes Adminkonto</span> : <>
                  <button className="text-button" type="button" disabled={busy} onClick={() => onAction({ kind: "creator", id: user.id, name: user.name, disabled: user.disabled, version: user.version, creatorEnabled: user.roles.includes("creator") })}>
                    {user.roles.includes("creator") ? "Kurserstellung entziehen" : "Kurserstellung freischalten"}
                  </button>
                  <button className="text-button" type="button" disabled={busy} onClick={() => onAction({ kind: "user", ...user })}>
                    {user.disabled ? "Aktivieren" : "Deaktivieren"}
                  </button>
                </>}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AdminCoursesTable({ courses, busy, onAction }: { courses: AdminCourseRow[]; busy: boolean; onAction: (action: AdminAction) => void; }) {
  return (
    <table className="admin-table">
      <thead>
        <tr><th scope="col">Kurs</th><th scope="col">Anbieter</th><th scope="col">Veröffentlichung</th><th scope="col">Status</th><th scope="col">Aktionen</th></tr>
      </thead>
      <tbody>
        {courses.map(course => (
          <tr key={`${course.source}:${course.id}`}>
            <th scope="row">{course.title}</th>
            <td>{course.ownerName}<small>{course.ownerEmail}</small></td>
            <td>{statuses[course.status] ?? course.status}{course.deleted && <small>Im Papierkorb</small>}</td>
            <td>{course.disabled ? "Deaktiviert" : "Aktiv"}</td>
            <td>
              <div className="admin-row-actions">
                <button className="text-button" type="button" disabled={busy} onClick={() => onAction({ kind: "course", ...course, name: course.title })}>
                  {course.disabled ? "Aktivieren" : "Deaktivieren"}
                </button>
                {course.source === "workshop" && (
                  <Link className="underlined-link" href={`/admin/schreibwerkstatt/kurse/${course.id}`} prefetch={false}>
                    {course.status === "published" && !course.disabled ? "Vorschau / Entwurf" : "Kurs ansehen"}
                  </Link>
                )}
                {course.slug && course.status === "published" && !course.disabled && (
                  <Link className="underlined-link" href={`/schreibwerkstatt/kurse/${course.slug}`} prefetch={false}>Öffentliche Seite</Link>
                )}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AdminSalesTable({ sales }: { sales: AdminSaleRow[]; }) {
  return (
    <table className="admin-table">
      <thead>
        <tr>
          <th scope="col">Bestellung / Kurs</th><th scope="col">Anbieter / Käufer</th><th scope="col">Kaufdatum</th>
          <th scope="col">Betrag / Erstattung</th><th scope="col">Gebühren / Auszahlung</th><th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {sales.map(sale => (
          <tr key={sale.id}>
            <th scope="row">{sale.reference}<small>{sale.courseTitle}</small></th>
            <td>{sale.creatorName}<small>{sale.buyerEmail ?? "Konto nicht verfügbar"}</small></td>
            <td>{date(sale.purchasedAt)}</td>
            <td>{adminEuro(sale.amountCents)}<small>Erstattet: {adminEuro(sale.refundedCents)}</small></td>
            <td>{adminEuro(sale.feeCents)}<small>Auszahlung: {adminEuro(sale.payoutCents)}</small></td>
            <td>
              {statuses[sale.paymentStatus] ?? sale.paymentStatus}
              <small>Auszahlung: {statuses[sale.payoutStatus] ?? sale.payoutStatus}</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
