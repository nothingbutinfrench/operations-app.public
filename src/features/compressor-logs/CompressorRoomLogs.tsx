import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { compressorEquipmentGroups, mergeCompressorFieldOrder, originalCompressorFieldOrder, type CompressorMeasurement } from "./fields";
import "./CompressorRoomLogs.css";

type Reading = { id: string; entry_id: string; field_id: string; display_label: string; numeric_value: number | null; status_value: string | null };
type Entry = { id: string; log_date: string; shift: string; employee_initials: string; created_at: string };
type Draft = Record<string, string>;
const shifts = ["6 AM", "2 PM", "10 PM"];
const colors = ["Green", "Blue", "Red", "Yellow"];

function todayLocal() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function isSchemaMissing(error: { code?: string; message?: string } | null) {
  return !!error && (["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code ?? "") || /could not find the function|could not find the table|does not exist/i.test(error.message ?? ""));
}

export default function CompressorRoomLogs({ onClose, onLogSaved }: { onClose: () => void; onLogSaved: () => Promise<void> }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [fieldOrder, setFieldOrder] = useState<string[]>(originalCompressorFieldOrder);
  const [draft, setDraft] = useState<Draft>({});
  const [entryDate, setEntryDate] = useState(todayLocal());
  const [shift, setShift] = useState("");
  const [initials, setInitials] = useState("");
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<CompressorMeasurement | null>(null);
  const [numberValue, setNumberValue] = useState("");
  const [openEntry, setOpenEntry] = useState<string | null>(null);
  const [orderSaving, setOrderSaving] = useState(false);
  const saveLock = useRef(false);
  const fieldById = useMemo(() => new Map(compressorEquipmentGroups.flatMap((group) => group.measurements.map((field) => [field.id, field] as const))), []);

  const loadData = useCallback(async () => {
    setLoading(true); setLoadError(""); setSchemaMissing(false);
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) { setLoadError("Your sign-in session could not be verified. Please sign in again."); setLoading(false); return; }
    const [version, orderResult, entryResult] = await Promise.all([
      supabase.rpc("compressor_room_log_schema_version"),
      supabase.from("compressor_room_field_orders").select("field_order").eq("user_id", user.id).maybeSingle(),
      supabase.from("compressor_room_log_entries").select("id,log_date,shift,employee_initials,created_at").order("log_date", { ascending: false }).order("created_at", { ascending: false }).limit(100),
    ]);
    const missing = [version.error, orderResult.error, entryResult.error].some(isSchemaMissing)
      || (!version.error && version.data !== 1);
    if (missing) { setSchemaMissing(true); setLoading(false); return; }
    const error = version.error ?? orderResult.error ?? entryResult.error;
    if (error) { setLoadError(error.code === "42501" ? "Access was denied by the current Supabase policies. Ask an administrator to check authenticated-user RLS access." : "Compressor logs could not be loaded. Check your connection and try again."); setLoading(false); return; }
    setFieldOrder(mergeCompressorFieldOrder(orderResult.data?.field_order));
    const loadedEntries = (entryResult.data ?? []) as Entry[];
    setEntries(loadedEntries);
    if (loadedEntries.length) {
      const result = await supabase.from("compressor_room_log_measurements").select("id,entry_id,field_id,display_label,numeric_value,status_value").in("entry_id", loadedEntries.map((entry) => entry.id));
      if (result.error) {
        if (isSchemaMissing(result.error)) setSchemaMissing(true);
        else setLoadError("Saved compressor readings could not be loaded. Check your connection and try again.");
      } else setReadings((result.data ?? []) as Reading[]);
    } else setReadings([]);
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const saveOrder = async (next: string[]) => {
    setFieldOrder(next); setOrderSaving(true); setMessage("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setMessage("Sign in again to save your field order."); setOrderSaving(false); return; }
    const { error } = await supabase.from("compressor_room_field_orders").upsert({ user_id: user.id, field_order: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) { setMessage(isSchemaMissing(error) ? "Apply the Compressor Room Logs migration to enable saved field order." : "Field order was not saved. Please try again."); await loadData(); }
    setOrderSaving(false);
  };

  const moveField = (fieldId: string, direction: -1 | 1) => {
    const group = compressorEquipmentGroups.find((item) => item.measurements.some((field) => field.id === fieldId));
    if (!group) return;
    const ids = fieldOrder.filter((id) => group.measurements.some((field) => field.id === id));
    const position = ids.indexOf(fieldId); const target = position + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[position], ids[target]] = [ids[target], ids[position]];
    // Preserve the current cross-group slot sequence while replacing this group's internal order.
    let index = 0;
    const merged = fieldOrder.map((id) => group.measurements.some((field) => field.id === id) ? ids[index++] : id);
    void saveOrder(merged);
  };

  const updateMeasurement = (value: string) => { if (selected) setDraft((current) => ({ ...current, [selected.id]: value })); };

  const saveEntry = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage("");
    if (saveLock.current || saving) return;
    if (!entryDate || !shift || !initials.trim()) { setMessage("Enter a date, select a shift, and add employee initials."); return; }
    const measurements = Object.entries(draft).filter(([, value]) => value !== "").map(([fieldId, value]) => {
      const field = fieldById.get(fieldId)!;
      return field.kind === "number" ? { field_id: field.id, display_label: field.label, numeric_value: Number(value) } : { field_id: field.id, display_label: field.label, status_value: value };
    });
    if (!measurements.length) { setMessage("Add at least one measurement or status before saving."); return; }
    saveLock.current = true; setSaving(true);
    const { error } = await supabase.rpc("create_compressor_room_log", { p_log_date: entryDate, p_shift: shift, p_employee_initials: initials.trim(), p_measurements: measurements });
    if (error) {
      setMessage(isSchemaMissing(error) ? "Compressor Room Logs are not set up yet. Apply the migration shown below." : error.code === "42501" ? "Access was denied by Supabase. Ask an administrator to check the authenticated-user insert policies." : "The log was not saved. Your entries remain here so you can retry.");
    } else {
      setDraft({}); setInitials(""); setMessage("Compressor room log saved."); await Promise.all([loadData(), onLogSaved()]);
    }
    saveLock.current = false; setSaving(false);
  };

  const groups = compressorEquipmentGroups.map((group) => ({ ...group, measurements: fieldOrder.filter((id) => group.measurements.some((field) => field.id === id)).map((id) => fieldById.get(id)!) }));
  const histories = new Map<string, Reading[]>();
  readings.forEach((reading) => histories.set(reading.entry_id, [...(histories.get(reading.entry_id) ?? []), reading]));

  return <div className="zam-log-backdrop compressor-backdrop" onClick={onClose}>
    <section className="zam-log-dialog compressor-dialog" role="dialog" aria-modal="true" aria-labelledby="compressor-title" onClick={(event) => event.stopPropagation()}>
      <div className="section-header zam-log-header"><div><h2 id="compressor-title">Compressor Room Logs</h2><div className="task-meta">Daily readings · Saved to the shared operations database</div></div><button type="button" className="action-button" onClick={onClose}>Close</button></div>
      {loading ? <p className="muted">Loading compressor logs…</p> : schemaMissing ? <section className="compressor-setup"><h3>Database setup required</h3><p>The Compressor Room Logs tables and functions are not available yet. Apply the migration file <code>supabase/migrations/20261014_compressor_room_logs.sql</code> in the Supabase SQL Editor, then reload this screen. No readings have been saved locally.</p></section> : <>
        {loadError && <p className="error-message" role="alert">{loadError} <button className="action-button" type="button" onClick={() => void loadData()}>Retry</button></p>}
        <form className="compressor-log-form" onSubmit={(event) => void saveEntry(event)}>
          <section className="compressor-entry-meta"><label>Date<input className="form-control" type="date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} required /></label><fieldset><legend>Shift</legend><div className="compressor-choice-row">{shifts.map((item) => <button key={item} type="button" className={`compressor-choice ${shift === item ? "selected" : ""}`} aria-pressed={shift === item} onClick={() => setShift(item)}>{item}</button>)}</div></fieldset><label>Employee initials<input className="form-control" value={initials} onChange={(event) => setInitials(event.target.value)} maxLength={12} required /></label></section>
          {groups.map((group) => <details className="compressor-group" key={group.id}><summary>{group.label}</summary><div className="compressor-fields">{group.measurements.map((field) => <div className="compressor-field" key={field.id}><button type="button" className="compressor-measure-button" onClick={() => { if (field.kind === "number") { setSelected(field); setNumberValue(draft[field.id] ?? ""); } else setDraft((current) => ({ ...current, [field.id]: current[field.id] ? "" : "Green" })); }}>{field.label}<span className="compressor-current">{draft[field.id] || "Tap to enter"}</span></button><div className="compressor-order"><button type="button" aria-label={`Move ${field.label} up`} disabled={orderSaving || group.measurements[0].id === field.id} onClick={() => moveField(field.id, -1)}>↑</button><button type="button" aria-label={`Move ${field.label} down`} disabled={orderSaving || group.measurements.at(-1)?.id === field.id} onClick={() => moveField(field.id, 1)}>↓</button></div>{field.kind === "status" && <div className="compressor-color-choices">{colors.map((color) => <button key={color} type="button" aria-pressed={draft[field.id] === color} className={`compressor-color-choice ${draft[field.id] === color ? "selected" : ""}`} onClick={() => setDraft((current) => ({ ...current, [field.id]: color }))}>{color}</button>)}</div>}</div>)}</div></details>)}
          <div className="compressor-form-actions"><button type="button" className="action-button" disabled={orderSaving} onClick={() => void saveOrder([...originalCompressorFieldOrder])}>Restore printed field order</button><button type="submit" className="action-button primary" disabled={saving}>{saving ? "Saving…" : "Save Compressor Log"}</button></div>
        </form>
        {message && <p className="save-confirmation" role="status">{message}</p>}
        <section className="compressor-history"><h3>Saved log history</h3>{entries.length === 0 ? <p className="muted">No compressor room logs have been saved yet.</p> : entries.map((entry) => <article key={entry.id} className="compressor-history-card"><button type="button" className="compressor-history-toggle" aria-expanded={openEntry === entry.id} onClick={() => setOpenEntry(openEntry === entry.id ? null : entry.id)}><strong>{entry.log_date} · {entry.shift}</strong><span>{entry.employee_initials} · {histories.get(entry.id)?.length ?? 0} entries</span></button>{openEntry === entry.id && <div className="compressor-history-values">{(histories.get(entry.id) ?? []).map((reading) => <div key={reading.id}><span>{reading.display_label}</span><strong>{reading.numeric_value ?? reading.status_value}</strong></div>)}</div>}</article>)}</section>
      </>}
      {selected && <div className="compressor-value-backdrop" onClick={() => setSelected(null)}><section className="compressor-value-dialog" role="dialog" aria-modal="true" aria-labelledby="compressor-measure-title" onClick={(event) => event.stopPropagation()}><h3 id="compressor-measure-title">{selected.label}</h3><label>{selected.label}<input autoFocus className="form-control" type="number" step="any" inputMode="decimal" value={numberValue} onChange={(event) => setNumberValue(event.target.value)} /></label><div className="compressor-form-actions"><button type="button" className="action-button" onClick={() => setSelected(null)}>Cancel</button><button type="button" className="action-button primary" onClick={() => { if (numberValue.trim() !== "" && Number.isFinite(Number(numberValue))) updateMeasurement(numberValue); else if (!numberValue.trim()) setDraft((current) => { const next = { ...current }; delete next[selected.id]; return next; }); setSelected(null); }}>Save value</button></div></section></div>}
    </section>
  </div>;
}
