"use client";

import { useId, useRef } from "react";

export function ContentTypePicker<T extends string>({ label, prompt, cancel, choices, disabled, onSelect, triggerClassName = "button button-secondary" }: {
  label: string; prompt: string; cancel: string; choices: { value: T; label: string; group: string; disabled?: boolean }[];
  disabled: boolean; onSelect: (value: T) => void; triggerClassName?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return <>
    <button type="button" className={triggerClassName} disabled={disabled} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{label}</button>
    <dialog ref={dialog} className="content-type-dialog" aria-labelledby={titleId}>
      <div className="editor-overlay-header"><h2 id={titleId}>{label}</h2><button type="button" className="text-button" onClick={() => dialog.current?.close()}>{cancel}</button></div>
      <div className="editor-overlay-body"><p>{prompt}</p>{Array.from(new Set(choices.map((choice) => choice.group))).map((group) => <section className="content-type-group" key={group} aria-label={group}><h3>{group}</h3><div className="content-type-choices">{choices.filter((choice) => choice.group === group).map((choice) => <button type="button" className="button button-secondary" key={choice.value} disabled={disabled || choice.disabled} onClick={() => { dialog.current?.close(); onSelect(choice.value); }}>{choice.label}</button>)}</div></section>)}</div>
    </dialog>
  </>;
}
