

import { useCallback, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";

import type { ChangeEvent } from "react";

import { supabase } from "./lib/supabase";
import { generateUuid } from "./lib/uuid";
import { compressTaskPhoto } from "./lib/taskPhoto";
import CompressorRoomLogs from "./features/compressor-logs/CompressorRoomLogs";
import { COMPRESSOR_SHIFTS, useCompressorShiftStatus } from "./features/compressor-logs/useCompressorShiftStatus";

import "./App.css";



type TaskStatus = "Unassigned" | "In progress" | "Completed";



type Task = {

  id: string;

  title: string;

  priority: number;

  status: TaskStatus;

  assignee: string;

  note: string;

  photo?: string;
  photoPath?: string;

  createdAt: string;
  submittedBy?: string;
  completedBy?: string;
  completedAt?: string;
  completionNote?: string;

};

type TaskRow = {
  id: string;
  title: string;
  priority: number;
  status: TaskStatus;
  photo_url: string | null;
  submitter_name: string | null;
  submission_notes: string | null;
  assignee: string | null;
  completion_notes: string | null;
  completed_by: string | null;
  created_at: string;
  completed_at: string | null;
};

function taskFromRow(row: TaskRow, signedPhoto?: string): Task {
  return {
    id: row.id,
    title: row.title,
    priority: row.priority,
    status: row.status,
    photoPath: row.photo_url || undefined,
    photo: signedPhoto,
    submittedBy: row.submitter_name || undefined,
    note: row.submission_notes || "",
    assignee: row.assignee || "",
    completionNote: row.completion_notes || undefined,
    completedBy: row.completed_by || undefined,
    createdAt: row.created_at,
    completedAt: row.completed_at || undefined,
  };
}

function taskChangesToRow(changes: Partial<Task>): Partial<TaskRow> {
  const row: Partial<TaskRow> = {};
  if (changes.title !== undefined) row.title = changes.title;
  if (changes.priority !== undefined) row.priority = changes.priority;
  if (changes.status !== undefined) row.status = changes.status;
  if (changes.submittedBy !== undefined) row.submitter_name = changes.submittedBy || null;
  if (changes.note !== undefined) row.submission_notes = changes.note || null;
  if (changes.assignee !== undefined) row.assignee = changes.assignee || null;
  if (changes.completionNote !== undefined) row.completion_notes = changes.completionNote || null;
  if (changes.completedBy !== undefined) row.completed_by = changes.completedBy || null;
  if (changes.completedAt !== undefined) row.completed_at = changes.completedAt || null;
  return row;
}

function taskPhotoExtension(file: File): string | null {
  const extensions: Record<string, string> = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
    "image/gif": "gif", "image/heic": "heic", "image/heif": "heif", "image/avif": "avif",
  };
  const fromMime = extensions[file.type.toLowerCase()];
  if (fromMime) return fromMime;
  const fromName = file.name.toLowerCase().match(/\.([^.]+)$/)?.[1];
  return fromName === "jpeg" ? "jpg" : ["jpg", "png", "webp", "gif", "heic", "heif", "avif"].includes(fromName ?? "") ? fromName! : null;
}

const MAX_TASK_PHOTO_BYTES = 50 * 1024 * 1024;



type Co2Log = {
  id: string;
  date: string;
  rink: "Monitni" | "Nieuwendyk";
  readingTime: string;
  reading: number;
  needsReport: boolean;
  reporter?: string;
  reportedTime?: string;
  createdAt: string;
};

type MileageLog = {
  id: string;
  date: string;
  zamboni: "Zamboni 1" | "Zamboni 2";
  mileage: string;
  employee: string;
  createdAt: string;
};

type WipeDownLog = {
  id: string;
  date: string;
  zamboni: "Zamboni 1" | "Zamboni 2";
  employee: string;
  completedAt: string;
};

type LegacyMaintenanceLog = {
  id: string;
  date: string;
  employee: string;
  items: { label: string; checked: boolean }[];
  notes: string;
  createdAt: string;
};

type MaintenanceLog = {
  id: string;
  machine: "Dolores" | "Montini";
  wipeDown: boolean;
  dailyMaintenance: boolean;
  dailyMaintenanceNotes: string;
  oilCheck: boolean;
  oilNotes: string;
  additionalNotes: string;
  employee: string;
  date: string;
  completedAt: string;
} | LegacyMaintenanceLog;

type IceLog = {
  id: number;
  date: string;
  facility: string;
  rink: string;
  time: string;
  zamboni: string;
  driver: string;
  maintenanceType: string;
  cutAmount: string;
  waterAmount: string;
  fuelTankReplaced: boolean;
  notes: string;
};



const fractions = ["", "1/8", "1/4", "3/8", "1/2", "5/8", "3/4", "7/8", "1"];
const maintenanceOptions = ["NFC", "WS", "DS", "C+E"];
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};



function readLocalRecords<T>(key: string): T[] {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T[] : [];
  } catch {
    return [];
  }
}

function saveLocalRecords<T>(key: string, records: T[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}

function priorityClass(priority: number) {

  if (priority <= 2) return "priority-high";

  if (priority <= 3) return "priority-medium";

  return "priority-low";

}

type TimeInputProps = {
  value: string;
  onChange: (value: string) => void;
  type?: "time" | "text";
  placeholder?: string;
  required?: boolean;
  "aria-label"?: string;
};

function TimeInput({ value, onChange, type = "text", placeholder, required, ...ariaProps }: TimeInputProps) {
  function setCurrentTime() {
    const now = new Date();
    const currentTime = type === "time"
      ? `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
      : now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    onChange(currentTime);
  }

  return (
    <span className="time-input-wrap">
      <input className="form-control" type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} required={required} {...ariaProps} />
      <button className="now-button" type="button" onClick={setCurrentTime}>Now</button>
    </span>
  );
}



export default function App({ onSignOut, signOutError }: { onSignOut: () => void; signOutError: string }) {

  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskLoadState, setTaskLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [taskLoadError, setTaskLoadError] = useState("");
  const [taskActionError, setTaskActionError] = useState("");
  const [taskActionMessage, setTaskActionMessage] = useState("");
  const [taskPhotoError, setTaskPhotoError] = useState("");
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskPhotoUploading, setTaskPhotoUploading] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "connected" | "unavailable">("connecting");
  const taskWriteLock = useRef(false);

  const { statuses: compressorShiftStatuses, error: compressorShiftError, onLogSaved: refreshCompressorShiftStatuses } = useCompressorShiftStatus();

  const [skylerNote, setSkylerNote] = useState(

    "High priority: Check resurfacer water level before next cut."

  );

  const [editingNote, setEditingNote] = useState(false);

  const [showCompleted, setShowCompleted] = useState(false);

  const [showZamboni, setShowZamboni] = useState(false);
  const [showZamLog, setShowZamLog] = useState(false);
  const [showZamMaintenance, setShowZamMaintenance] = useState(false);
  const [showCompressorLogs, setShowCompressorLogs] = useState(false);

  const [showNewTask, setShowNewTask] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [completionName, setCompletionName] = useState("");
  const [completionNote, setCompletionNote] = useState("");

  const [driver, setDriver] = useState("");
  const [cutAmount, setCutAmount] = useState("");
  const [waterAmount, setWaterAmount] = useState("");
  const [maintenanceType, setMaintenanceType] = useState("NFC");
  const [selectedRink, setSelectedRink] = useState("Monitni");
  const [selectedZamboni, setSelectedZamboni] = useState("Zamboni 1");
  const [cutTime, setCutTime] = useState("");
  const [fuelTankReplaced, setFuelTankReplaced] = useState(false);
  const [entryNotes, setEntryNotes] = useState("");
  const [exportDate, setExportDate] = useState(today());
  const [saveMessage, setSaveMessage] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);
  const [iceLogs, setIceLogs] = useState<IceLog[]>(() => {
    try {
      const saved = localStorage.getItem("rink-operations-ice-logs");
      return saved ? JSON.parse(saved) as IceLog[] : [];
    } catch {
      return [];
    }
  });
  const [co2Logs, setCo2Logs] = useState<Co2Log[]>(() => readLocalRecords("rink-operations-co2-logs"));
  const [mileageLogs, setMileageLogs] = useState<MileageLog[]>(() => readLocalRecords("rink-operations-mileage-logs"));
  const [wipeDownLogs, setWipeDownLogs] = useState<WipeDownLog[]>(() => readLocalRecords("rink-operations-wipe-down-logs"));
  const [maintenanceLogs, setMaintenanceLogs] = useState<MaintenanceLog[]>(() => readLocalRecords("rink-operations-maintenance-logs"));
  const [co2Rink, setCo2Rink] = useState<Co2Log["rink"]>("Monitni");
  const [co2ReadingTime, setCo2ReadingTime] = useState("");
  const [co2Reading, setCo2Reading] = useState("");
  const [co2NeedsReport, setCo2NeedsReport] = useState<boolean | null>(null);
  const [co2Reporter, setCo2Reporter] = useState("");
  const [co2ReportedTime, setCo2ReportedTime] = useState("");
  const [co2Saving, setCo2Saving] = useState(false);
  const co2SaveLock = useRef(false);
  const [zamEmployee, setZamEmployee] = useState("");
  const [mileageValues, setMileageValues] = useState<Record<string, string>>({ "Zamboni 1": "", "Zamboni 2": "" });
  const [maintenanceMachine, setMaintenanceMachine] = useState<"Dolores" | "Montini" | "">("");
  const [maintenanceWipeDown, setMaintenanceWipeDown] = useState<boolean | null>(null);
  const [maintenanceDailyDone, setMaintenanceDailyDone] = useState<boolean | null>(null);
  const [maintenanceDailyNotes, setMaintenanceDailyNotes] = useState("");
  const [maintenanceOilDone, setMaintenanceOilDone] = useState<boolean | null>(null);
  const [maintenanceOilNotes, setMaintenanceOilNotes] = useState("");
  const [maintenanceAdditionalNotes, setMaintenanceAdditionalNotes] = useState("");
  const [maintenanceEmployee, setMaintenanceEmployee] = useState("");
  const [maintenanceDate, setMaintenanceDate] = useState(today());
  const [maintenanceSaving, setMaintenanceSaving] = useState(false);
  const maintenanceSaveLock = useRef(false);
  const [zamMessage, setZamMessage] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] = useState("3");
  const [newNote, setNewNote] = useState("");
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [taskPhotoProcessing, setTaskPhotoProcessing] = useState(false);
  const [pendingPhotoPath, setPendingPhotoPath] = useState("");
  const photoInput = useRef<HTMLInputElement>(null);



  const activeTasks = tasks.filter((task) => task.status !== "Completed");

  const completedTasks = tasks.filter((task) => task.status === "Completed");

  const recentCompletedTasks = completedTasks
    .filter((task) => {
      const completedAt = task.completedAt ? new Date(task.completedAt).getTime() : Number.NaN;
      return Number.isFinite(completedAt) && completedAt >= Date.now() - 24 * 60 * 60 * 1000 && completedAt <= Date.now();
    })
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));

  const visibleTasks = showCompleted ? completedTasks : activeTasks;
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;


  const resolveTaskPhotos = useCallback(async (items: Task[]) => {
    const paths = [...new Set(items.flatMap((task) => task.photoPath ? [task.photoPath] : []))];
    if (!paths.length) { setTaskPhotoError(""); return items; }

    const photoUrls = new Map<string, string>();
    let hadError = false;
    for (let offset = 0; offset < paths.length; offset += 100) {
      const batch = paths.slice(offset, offset + 100);
      try {
        const { data, error } = await supabase.storage.from("task-photos").createSignedUrls(batch, 15 * 60);
        if (error || !data) { hadError = true; continue; }
        for (const item of data) {
          if (item.path && item.signedUrl && !item.error) photoUrls.set(item.path, item.signedUrl);
          else hadError = true;
        }
      } catch {
        hadError = true;
      }
    }
    setTaskPhotoError(hadError ? "Some task photos couldn't be loaded securely. Check task-photos Storage access and try refreshing tasks." : "");
    return items.map((task) => ({ ...task, photo: task.photoPath ? photoUrls.get(task.photoPath) : undefined }));
  }, []);

  const refreshTaskList = useCallback(async (initialLoad = false) => {
    if (initialLoad) {
      setTaskLoadState("loading");
      setTaskLoadError("");
    }

    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      const message = error.code === "42501" || error.code === "PGRST301"
        ? "Task access was denied. Check this signed-in account's task policies and database grants."
        : "Tasks couldn't be loaded. Check your connection and try again.";
      setTaskLoadError(message);
      if (initialLoad) setTaskLoadState("error");
      return false;
    }

    const rows = (data ?? []) as TaskRow[];
    const tasksWithPhotos = await resolveTaskPhotos(rows.map((row) => taskFromRow(row)));
    setTasks(tasksWithPhotos);
    setTaskLoadError("");
    setTaskLoadState("loaded");
    return true;
  }, [resolveTaskPhotos]);

  useEffect(() => {
    let mounted = true;

    void refreshTaskList(true);
    const channel = supabase
      .channel("operations-tasks")
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => {
        if (mounted) void refreshTaskList();
      })
      .subscribe((status) => {
        if (!mounted) return;
        if (status === "SUBSCRIBED") setRealtimeStatus("connected");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setRealtimeStatus("unavailable");
      });

    return () => {
      mounted = false;
      void supabase.removeChannel(channel);
    };
  }, [refreshTaskList]);

  const hasTaskPhotoPaths = tasks.some((task) => !!task.photoPath);
  useEffect(() => {
    if (!hasTaskPhotoPaths) return;
    const timer = window.setInterval(() => void refreshTaskList(), 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [hasTaskPhotoPaths, refreshTaskList]);



  async function updateTask(id: string, changes: Partial<Task>) {
    if (taskWriteLock.current) return false;
    const update = taskChangesToRow(changes);
    if (Object.keys(update).length === 0) return true;

    taskWriteLock.current = true;
    setTaskSaving(true);
    setTaskActionError("");
    setTaskActionMessage("");
    try {
      const { data, error } = await supabase
        .from("tasks")
        .update(update)
        .eq("id", id)
        .select("*")
        .single();

      if (error) {
        setTaskActionError(error.code === "42501" || error.code === "PGRST301"
          ? "This task couldn't be updated because access was denied. Check the signed-in account's task update policy."
          : "This task couldn't be saved. Your changes are still available to retry.");
        return false;
      }

      const [savedTask] = await resolveTaskPhotos([taskFromRow(data as TaskRow)]);
      setTasks((current) => current.map((task) => task.id === id ? savedTask : task));
      setTaskActionMessage("Task saved.");
      await refreshTaskList();
      return true;
    } catch {
      setTaskActionError("This task couldn't be saved. Check your connection and retry.");
      return false;
    } finally {
      taskWriteLock.current = false;
      setTaskSaving(false);
    }
  }



  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    if (!taskPhotoExtension(file)) {
      setTaskActionError("Choose a JPEG, PNG, WebP, GIF, HEIC, HEIF, or AVIF image.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_TASK_PHOTO_BYTES) {
      setTaskActionError("This photo is larger than the 50 MB upload limit. Choose a smaller photo and retry.");
      event.target.value = "";
      return;
    }
    setTaskActionError("");
    setTaskPhotoProcessing(true);
    try {
      const compressedPhoto = await compressTaskPhoto(file);
      setPendingPhotoPath("");
      setNewPhoto(compressedPhoto);
      setTaskActionMessage(`Photo prepared (${(compressedPhoto.size / 1024).toFixed(0)} KB).`);
    } catch (error) {
      setTaskActionError(error instanceof Error ? error.message : "The photo couldn't be prepared. Choose another photo and retry.");
    } finally {
      setTaskPhotoProcessing(false);
    }
  }



  async function addTask() {
    if (taskWriteLock.current || !newTitle.trim()) {
      if (!newTitle.trim()) alert("Enter a task description.");
      return;
    }

    taskWriteLock.current = true;
    setTaskSaving(true);
    setTaskActionError("");
    setTaskActionMessage("");
    try {
      let photoPath = pendingPhotoPath;
      if (newPhoto && !photoPath) {
        const extension = taskPhotoExtension(newPhoto);
        if (!extension) {
          setTaskActionError("Choose a supported image file before creating this task.");
          return;
        }
        setTaskPhotoUploading(true);
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) {
          setTaskActionError("Your sign-in session could not be verified. Sign in again before uploading the task photo.");
          return;
        }
        photoPath = `${user.id}/${generateUuid()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("task-photos").upload(photoPath, newPhoto, {
          cacheControl: "3600",
          contentType: newPhoto.type || (extension === "jpg" ? "image/jpeg" : `image/${extension}`),
          upsert: false,
        });
        if (uploadError) {
          setTaskActionError("The task photo couldn't be uploaded, so the task was not submitted. Your form is still here; check bucket file size/type settings or Storage access and retry.");
          return;
        }
        setPendingPhotoPath(photoPath);
      }

      const { data, error } = await supabase
        .from("tasks")
        .insert({
          title: newTitle.trim(),
          priority: Number(newPriority),
          status: "Unassigned",
          photo_url: photoPath || null,
          submitter_name: null,
          submission_notes: newNote.trim() || null,
          assignee: null,
          completion_notes: null,
          completed_by: null,
          completed_at: null,
        })
        .select("*")
        .single();

      if (error) {
        console.error("Task insert failed:", {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        });
        setTaskActionError(error.code === "42501" || error.code === "PGRST301"
          ? "This task couldn't be created because access was denied. Check the signed-in account's task insert policy."
          : "This task couldn't be saved. Your entry is still here so you can retry.");
        return;
      }

      const [savedTask] = await resolveTaskPhotos([taskFromRow(data as TaskRow)]);
      setTasks((current) => [savedTask, ...current.filter((task) => task.id !== savedTask.id)]);
      setTaskActionMessage("Task saved.");

      setNewTitle("");
      setNewPriority("3");
      setNewNote("");
      setNewPhoto(null);
      setPendingPhotoPath("");
      if (photoInput.current) photoInput.current.value = "";
      setShowNewTask(false);

      const refreshed = await refreshTaskList();
      if (!refreshed) {
        setTaskActionMessage("Task saved, but the task list couldn't refresh. Use Refresh tasks to retry.");
      }
    } catch (error) {
      const diagnostic = error instanceof Error ? error.message : String(error);
      console.error("Unexpected error while creating task:", diagnostic);
      setTaskActionError(diagnostic
        ? `This task couldn't be saved: ${diagnostic}`
        : "This task couldn't be saved. Check your connection and retry.");
    } finally {
      setTaskPhotoUploading(false);
      taskWriteLock.current = false;
      setTaskSaving(false);
    }
  }

  async function markTaskComplete(task: Task) {
    if (!completionName.trim()) return;
    const saved = await updateTask(task.id, {
      status: "Completed",
      completedBy: completionName.trim(),
      completedAt: new Date().toISOString(),
      completionNote: completionNote.trim() || undefined,
    });
    if (!saved) return;
    setSelectedTaskId(null);
    setCompletionName("");
    setCompletionNote("");
  }

  async function restoreTask(task: Task) {
    const saved = await updateTask(task.id, {
      status: "In progress",
      completedBy: "",
      completedAt: "",
      completionNote: "",
    });
    if (!saved) return;
    setSelectedTaskId(null);
    setCompletionName("");
    setCompletionNote("");
    setTaskActionMessage("Task moved back to active tasks.");
  }

  function relativePriority(priority: number) {
    if (priority <= 2) return "High priority";
    if (priority === 3) return "Normal priority";
    return "Low priority";
  }

  function formatTime(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
  }

  function submitZamboni() {
    if (savingEntry) return;
    if (!cutTime) {
      alert("Please select the time of the ice cut.");
      return;
    }
    if (!waterAmount) {
      alert("Please select the amount of water used.");
      return;
    }
    if (!driver.trim()) {
      alert("Please enter the driver's name.");
      return;
    }

    setSavingEntry(true);
    const entry: IceLog = {
      id: Date.now(),
      date: today(),
      facility: selectedRink,
      rink: selectedRink,
      time: cutTime,
      zamboni: selectedZamboni,
      driver: driver.trim(),
      maintenanceType,
      cutAmount,
      waterAmount,
      fuelTankReplaced,
      notes: entryNotes.trim(),
    };

    const updated = [entry, ...iceLogs];
    setIceLogs(updated);
    try {
      localStorage.setItem("rink-operations-ice-logs", JSON.stringify(updated));
      setSaveMessage("Ice-cut entry saved successfully.");
    } catch {
      setIceLogs(iceLogs);
      alert("This browser could not save the entry locally. Please check available storage and try again.");
      setSavingEntry(false);
      return;
    }
    setShowZamboni(false);
    setCutTime("");
    setSelectedRink("Monitni");
    setSelectedZamboni("Zamboni 1");
    setCutAmount("");
    setWaterAmount("");
    setMaintenanceType("NFC");
    setFuelTankReplaced(false);
    setEntryNotes("");
    setDriver("");
    window.setTimeout(() => setSavingEntry(false), 400);
  }

  function saveCo2Log() {
    if (co2SaveLock.current) return;
    if (!co2ReadingTime || !co2Reading.trim() || co2NeedsReport === null || (co2NeedsReport && (!co2Reporter.trim() || !co2ReportedTime))) {
      setZamMessage("Complete all required CO₂ fields before saving.");
      return;
    }
    const decimal = Number(co2Reading);
    if (!Number.isFinite(decimal)) {
      setZamMessage("Enter the CO₂ reading as a decimal number.");
      return;
    }
    co2SaveLock.current = true;
    setCo2Saving(true);
    const record: Co2Log = {
      id: generateUuid(), date: today(), rink: co2Rink, readingTime: co2ReadingTime,
      reading: decimal, needsReport: co2NeedsReport,
      ...(co2NeedsReport ? { reporter: co2Reporter.trim(), reportedTime: co2ReportedTime } : {}),
      createdAt: new Date().toISOString(),
    };
    const updated = [record, ...co2Logs];
    if (saveLocalRecords("rink-operations-co2-logs", updated)) {
      setCo2Logs(updated);
      setCo2ReadingTime(""); setCo2Reading(""); setCo2NeedsReport(null); setCo2Reporter(""); setCo2ReportedTime("");
      setZamMessage("CO₂ reading saved.");
    } else setZamMessage("Could not save this entry in browser storage. Check available storage and try again.");
    window.setTimeout(() => { co2SaveLock.current = false; setCo2Saving(false); }, 450);
  }

  function saveMileage(zamboni: MileageLog["zamboni"]) {
    const mileage = mileageValues[zamboni].trim();
    if (!zamEmployee.trim() || !mileage) { setZamMessage("Enter the employee name and mileage before saving."); return; }
    const record: MileageLog = { id: generateUuid(), date: today(), zamboni, mileage, employee: zamEmployee.trim(), createdAt: new Date().toISOString() };
    const updated = [record, ...mileageLogs];
    if (!saveLocalRecords("rink-operations-mileage-logs", updated)) { setZamMessage("Could not save the mileage entry in browser storage."); return; }
    setMileageLogs(updated); setMileageValues((values) => ({ ...values, [zamboni]: "" })); setZamMessage(`${zamboni} mileage saved.`);
  }

  function completeWipeDown(zamboni: WipeDownLog["zamboni"]) {
    if (!zamEmployee.trim()) { setZamMessage("Enter the employee name before recording wipe-down completion."); return; }
    if (wipeDownLogs.some((entry) => entry.date === today() && entry.zamboni === zamboni)) return;
    const record: WipeDownLog = { id: generateUuid(), date: today(), zamboni, employee: zamEmployee.trim(), completedAt: new Date().toISOString() };
    const updated = [record, ...wipeDownLogs];
    if (!saveLocalRecords("rink-operations-wipe-down-logs", updated)) { setZamMessage("Could not save the wipe-down entry in browser storage."); return; }
    setWipeDownLogs(updated); setZamMessage(`${zamboni} wipe-down recorded.`);
  }

  function saveMaintenanceRecord() {
    if (maintenanceSaveLock.current || maintenanceSaving) return;
    if (!maintenanceMachine || maintenanceWipeDown === null || maintenanceDailyDone === null || maintenanceOilDone === null || !maintenanceEmployee.trim() || !maintenanceDate) {
      setZamMessage("Select a Zamboni, answer each check, and enter employee name and date before saving.");
      return;
    }
    maintenanceSaveLock.current = true;
    setMaintenanceSaving(true);
    const record: MaintenanceLog = {
      id: generateUuid(),
      machine: maintenanceMachine,
      wipeDown: maintenanceWipeDown,
      dailyMaintenance: maintenanceDailyDone,
      dailyMaintenanceNotes: maintenanceDailyNotes.trim(),
      oilCheck: maintenanceOilDone,
      oilNotes: maintenanceOilNotes.trim(),
      additionalNotes: maintenanceAdditionalNotes.trim(),
      employee: maintenanceEmployee.trim(),
      date: maintenanceDate,
      completedAt: new Date().toISOString(),
    };
    const updated = [record, ...maintenanceLogs];
    if (saveLocalRecords("rink-operations-maintenance-logs", updated)) {
      setMaintenanceLogs(updated);
      setMaintenanceMachine(""); setMaintenanceWipeDown(null); setMaintenanceDailyDone(null);
      setMaintenanceDailyNotes(""); setMaintenanceOilDone(null); setMaintenanceOilNotes("");
      setMaintenanceAdditionalNotes(""); setMaintenanceEmployee(""); setMaintenanceDate(today());
      setZamMessage("Maintenance record saved.");
    } else setZamMessage("Could not save the maintenance record in browser storage. Check available storage and try again.");
    window.setTimeout(() => { maintenanceSaveLock.current = false; setMaintenanceSaving(false); }, 500);
  }

  function exportDailyLog() {
    const entries = iceLogs.filter((entry) => entry.date === exportDate);
    if (!entries.length) {
      alert(`There are no ice-cut entries for ${exportDate} to export.`);
      return;
    }
    const rows = entries.slice().sort((a, b) => a.rink.localeCompare(b.rink) || a.time.localeCompare(b.time)).map((entry) => ({
      Date: entry.date,
      Rink: entry.rink || entry.facility,
      "Cut Time": entry.time,
      "Amount Cut": entry.cutAmount,
      "Water Used": entry.waterAmount,
      Zamboni: entry.zamboni,
      "Maintenance Type": entry.maintenanceType,
      "Fuel Tank Replaced": entry.fuelTankReplaced,
      Notes: entry.notes,
      "Driver Name": entry.driver,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet["!cols"] = [12, 18, 12, 14, 14, 16, 20, 22, 36, 20].map((wch) => ({ wch }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Ice Cut Log");
    XLSX.writeFile(workbook, `ice-cut-log-${exportDate}.xlsx`);
  }



  return (

    <main className="app-shell">

      <header className="app-header">

        <div>

          <h1>❄ Rink Operations</h1>

          <div className="app-subtitle">Facility management · Daily overview</div>

        </div>

        <div className="app-header-actions">
          <span className="demo-label">LOCAL DEMO</span>
          <button className="action-button sign-out-button" onClick={onSignOut} type="button">Sign Out</button>
        </div>

      </header>

      {signOutError && <p className="auth-inline-error" role="alert">{signOutError}</p>}



      <section className="dashboard-grid" aria-label="Rink cut timers">

        {["Rink 1", "Rink 2"].map((rink) => (

          <article className="rink-timer" key={rink}>

            <div className="rink-name">{rink}</div>

            <div className="timer-value">--:--</div>

            <div className="timer-caption">Next cut time not configured</div>

          </article>

        ))}

      </section>



      <section className="panel">
        <div className="section-header">
          <h2>Compressor room shifts</h2>
          <span className="muted">Current facility date · updates automatically</span>
        </div>
        <div className="ice-plant-grid compressor-shift-grid" aria-label="Compressor room shift status">
          {COMPRESSOR_SHIFTS.map((shift) => {
            const status = compressorShiftStatuses[shift];
            const label = status === "complete" ? "Complete"
              : status === "overdue" ? "Overdue"
                : status === "not-due" ? "Not due"
                  : status === "checking" ? "Checking…" : "Status unavailable";
            return <div className={`log-status compressor-shift-indicator ${status}`} key={shift} role="status" aria-label={`${shift}: ${label}`}>
              <div className="status-time">{shift}</div>
              <div>{label}</div>
            </div>;
          })}
        </div>
        {compressorShiftError && <div className="compressor-shift-error" role="alert">{compressorShiftError}</div>}

      </section>



      <section className="panel">

        <div className="section-header">

          <h2>Notes from Skyler</h2>

          <button

            className="action-button"

            onClick={() => setEditingNote((value) => !value)}

            type="button"

          >

            {editingNote ? "Cancel" : "Edit"}

          </button>

        </div>

        {editingNote ? (

          <div style={{ display: "grid", gap: 7 }}>

            <textarea

              className="form-control"

              value={skylerNote}

              onChange={(event) => setSkylerNote(event.target.value)}

              rows={2}

              aria-label="Skyler's notice"

            />

            <button

              className="action-button primary"

              onClick={() => setEditingNote(false)}

              type="button"

            >

              Save note

            </button>

          </div>

        ) : (

          <div className="skyler-notice">

            {skylerNote || "No current notice."}

          </div>

        )}

      </section>



      <section className="panel">

        <div className="section-header">

          <h2>{showCompleted ? "Completed tasks" : "Active tasks"}</h2>

          <div className="task-section-actions">
            <button className="action-button" onClick={() => void refreshTaskList()} type="button" disabled={taskLoadState === "loading"}>
              Refresh tasks
            </button>

            <button

              className="action-button"

              onClick={() => {
                setTaskActionError("");
                setShowNewTask(true);
              }}

              type="button"
              disabled={taskLoadState !== "loaded" || taskSaving}

            >

              \+ Task

            </button>

            <button

              className="action-button"

              onClick={() => setShowCompleted((value) => !value)}

              type="button"

            >

              {showCompleted ? "Active" : `Completed (${completedTasks.length})`}

            </button>

          </div>

        </div>

        {taskLoadError && (
          <div className="task-state-message error" role="alert">
            <span>{taskLoadError}</span>
            <button className="action-button" onClick={() => void refreshTaskList(true)} type="button">Retry</button>
          </div>
        )}
        {taskActionError && !showNewTask && <p className="task-state-message error" role="alert">{taskActionError}</p>}
        {taskActionMessage && <p className="task-state-message success" role="status">{taskActionMessage}</p>}
        {taskPhotoError && <div className="task-state-message error" role="alert"><span>{taskPhotoError}</span><button className="action-button" onClick={() => void refreshTaskList()} type="button">Retry photo loading</button></div>}
        {realtimeStatus === "unavailable" && (
          <p className="task-realtime-note">Live task updates are unavailable. Use Refresh tasks to check for changes.</p>
        )}



        {showNewTask && (
          <div className="task-dialog-backdrop">
            <section
              className="task-dialog task-create-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-task-dialog-title"
              onKeyDown={(event) => {
                if (event.key === "Escape" && !taskSaving && !taskPhotoProcessing) setShowNewTask(false);
              }}
            >
              <div className="section-header">
                <h2 id="new-task-dialog-title">Add task</h2>
                <button className="action-button" onClick={() => setShowNewTask(false)} type="button" disabled={taskSaving || taskPhotoProcessing}>Close</button>
              </div>
              {taskActionError && <p className="task-state-message error" role="alert">{taskActionError}</p>}

            <div className="task-title-photo-row">
            <input

              className="form-control"

              placeholder="What needs to be done?"

              value={newTitle}

              onChange={(event) => setNewTitle(event.target.value)}

              autoFocus

            />
            <button
              className="action-button task-photo-button"
              onClick={() => photoInput.current?.click()}
              disabled={taskSaving || taskPhotoProcessing}
              type="button"
            >
              Take photo
            </button>
            </div>

            <select

              className="form-control"

              value={newPriority}

              onChange={(event) => setNewPriority(event.target.value)}

              aria-label="Task priority"

            >

              <option value="1">Priority 1 — Highest</option>

              <option value="2">Priority 2 — High</option>

              <option value="3">Priority 3 — Normal</option>

              <option value="4">Priority 4 — Low</option>

              <option value="5">Priority 5 — Lowest</option>

            </select>

            <textarea

              className="form-control"

              placeholder="Notes (optional)"

              value={newNote}

              onChange={(event) => setNewNote(event.target.value)}

              rows={2}

            />

            <input

              ref={photoInput}

              className="task-photo-input"

              type="file"

              accept="image/*"

              capture="environment"

              onChange={handlePhoto}

              aria-label="Attach task photo"

            />

            {newPhoto && (
              <p className="muted" role="status">Compressed photo ready: {newPhoto.name} ({(newPhoto.size / 1024).toFixed(0)} KB)</p>
            )}

            <button className="action-button primary" onClick={() => void addTask()} type="button" disabled={taskSaving || taskPhotoProcessing || taskLoadState !== "loaded"}>

              {taskPhotoProcessing ? "Compressing photo…" : taskPhotoUploading ? "Uploading photo…" : taskSaving ? "Saving…" : "Create task"}

            </button>

            </section>
          </div>

        )}



        <div className="task-list">

          {taskLoadState === "loading" && (
            <div className="muted" role="status">Loading tasks…</div>
          )}

          {taskLoadState === "loaded" && visibleTasks.length === 0 && (

            <div className="muted">Nothing to display here yet.</div>

          )}



          {taskLoadState === "loaded" && visibleTasks.map((task) => (

            <button
              className={`task-card ${priorityClass(task.priority)}`}
              key={task.id}
              onClick={() => { setSelectedTaskId(task.id); setCompletionName(""); setCompletionNote(""); }}
              type="button"
              aria-label={`View task: ${task.title}`}
            >

              {task.photo ? (

                <img className="task-photo" src={task.photo} alt="" />

              ) : task.photoPath ? (

                <div className="task-photo-placeholder" aria-label="Photo unavailable">
                  <span>Photo unavailable</span>
                </div>

              ) : (

                <div className="task-photo-placeholder" aria-label="No photo">

                  <span style={{ fontSize: 22 }}>▧</span>

                </div>

              )}



              <div className="task-content">

                <h3>{task.title}</h3>

                <div className="task-meta">{relativePriority(task.priority)}</div>
                {task.completedBy && <div className="task-meta">Completed by {task.completedBy}</div>}
              </div>
            </button>

          ))}

        </div>

      </section>



      {selectedTask && (
        <div className="task-dialog-backdrop" onClick={() => setSelectedTaskId(null)}>
          <section className="task-dialog" role="dialog" aria-modal="true" aria-labelledby="task-dialog-title" onClick={(event) => event.stopPropagation()}>
            <div className="section-header">
              <h2 id="task-dialog-title">Task details</h2>
              <button className="action-button" onClick={() => setSelectedTaskId(null)} type="button">Close</button>
            </div>
            {selectedTask.photo ? <img className="task-detail-photo" src={selectedTask.photo} alt="Task" /> : selectedTask.photoPath ? <div className="task-photo-load-error" role="status">Task photo unavailable. Use “Retry photo loading” on the dashboard to try again.</div> : null}
            <h3 className="task-detail-title">{selectedTask.title}</h3>
            <div className="task-detail-meta"><strong>{relativePriority(selectedTask.priority)}</strong></div>
            <div className="task-detail-meta">Submitted by {selectedTask.submittedBy || "Employee"} · {formatTime(selectedTask.createdAt)}</div>
            <div className="task-original-note">{selectedTask.note || "No submission notes."}</div>
            {selectedTask.status === "Completed" ? (
              <div className="task-completion-info">
                Completed by {selectedTask.completedBy || "Employee"}{selectedTask.completedAt ? ` · ${formatTime(selectedTask.completedAt)}` : ""}
                {selectedTask.completionNote && <p>{selectedTask.completionNote}</p>}
                <button className="action-button" type="button" onClick={() => void restoreTask(selectedTask)} disabled={taskSaving}>
                  {taskSaving ? "Saving…" : "Move back to active"}
                </button>
              </div>
            ) : (
              <div className="task-completion-form">
                <label>Employee name<input className="form-control" value={completionName} onChange={(event) => setCompletionName(event.target.value)} autoComplete="name" /></label>
                <label>Completion notes (optional)<textarea className="form-control" rows={3} value={completionNote} onChange={(event) => setCompletionNote(event.target.value)} /></label>
                {taskActionError && <p className="task-state-message error" role="alert">{taskActionError}</p>}
                <button className="action-button primary" disabled={!completionName.trim() || taskSaving} onClick={() => void markTaskComplete(selectedTask)} type="button">{taskSaving ? "Saving…" : "Mark task complete"}</button>
              </div>
            )}
          </section>
        </div>
      )}

      <section className="panel">
        <div className="section-header">
          <h2>Today's ice-cut log</h2>
          <div className="export-controls">
            <input className="form-control export-date" type="date" aria-label="Date to export" value={exportDate} onChange={(event) => setExportDate(event.target.value)} />
            <button className="action-button primary" onClick={exportDailyLog} type="button">
              Download Excel Log
            </button>
          </div>
        </div>
        <div className="demo-label" style={{ marginBottom: 8 }}>
          Saved on this tablet/browser. Export includes every entry for the selected date.
        </div>
        {saveMessage && <p className="save-confirmation" role="status">{saveMessage}</p>}
        <div style={{ display: "grid", gap: 7 }}>
          {iceLogs.filter((entry) => entry.date === today()).length === 0 && (
            <div className="muted">No entries saved today yet.</div>
          )}
          {iceLogs.filter((entry) => entry.date === today()).slice().sort((a, b) => a.rink.localeCompare(b.rink) || a.time.localeCompare(b.time)).map((entry) => (
            <div key={entry.id} style={{ padding: 10, borderRadius: 8, background: "#f3f5f0", fontSize: 12 }}>
              <strong>{entry.facility} · {entry.rink} · {entry.time}</strong>
              <div>{entry.maintenanceType} · Cut: {entry.cutAmount || "—"} · Water: {entry.waterAmount || "—"}</div>
              <div>{entry.zamboni} · Driver: {entry.driver} · Fuel tank replaced: {entry.fuelTankReplaced ? "Yes" : "No"}</div>
              {entry.notes && <div>Notes: {entry.notes}</div>}
            </div>
          ))}
        </div>
      </section>



      <section className="home-log-actions" aria-label="Daily logs">
        <div className="home-log-grid">
          <button className="action-button primary home-log-button" onClick={() => { setZamMessage(""); setShowZamLog(true); }} type="button">
            CO₂ Logs
          </button>
          <button className="action-button primary home-log-button" onClick={() => { setZamMessage(""); setMaintenanceDate(today()); setShowZamMaintenance(true); }} type="button">
            Zam Maintenance
          </button>
          <button className="action-button primary home-log-button compressor-home-button" onClick={() => setShowCompressorLogs(true)} type="button">
            Compressor Room Logs
          </button>
        </div>
      </section>

      <button className="action-button primary ice-log-floating" onClick={() => setShowZamboni(true)} type="button">
        <span aria-hidden="true">★</span> Ice Log
      </button>


      <div className="bottom-animation" aria-hidden="true">

        <div className="zamboni-animation">

          <img src="/zamboni.png" alt="" />

        </div>

      </div>



      {showZamLog && (
        <div className="zam-log-backdrop" onClick={() => setShowZamLog(false)}>
          <section className="zam-log-dialog" role="dialog" aria-modal="true" aria-labelledby="zam-log-title" onClick={(event) => event.stopPropagation()}>
            <div className="section-header zam-log-header">
              <div><h2 id="zam-log-title">Daily Zam Log</h2><div className="task-meta">{today()} · Saved on this device</div></div>
              <button className="action-button" onClick={() => setShowZamLog(false)} type="button">Close</button>
            </div>
            {zamMessage && <p className="save-confirmation" role="status">{zamMessage}</p>}
            <section className="zam-section">
              <h3>CO₂ Logs</h3>
              <div className="zam-rink-picks" role="group" aria-label="Select rink">
                {(["Monitni", "Nieuwendyk"] as const).map((rink) => <button key={rink} className={`zam-choice ${co2Rink === rink ? "selected" : ""}`} onClick={() => setCo2Rink(rink)} type="button" aria-pressed={co2Rink === rink}>{rink}</button>)}
              </div>
              <div className="zam-form-grid">
                <label>Time of reading<TimeInput value={co2ReadingTime} onChange={setCo2ReadingTime} placeholder="Enter time" /></label>
                <label>CO₂ reading<input className="form-control" type="number" step="any" value={co2Reading} onChange={(event) => setCo2Reading(event.target.value)} /></label>
              </div>
              <div className="zam-field-label">Does this reading need to be reported?</div>
              <div className="zam-rink-picks" role="group" aria-label="Needs reporting">
                <button className={`zam-choice ${co2NeedsReport === true ? "selected" : ""}`} onClick={() => setCo2NeedsReport(true)} type="button" aria-pressed={co2NeedsReport === true}>Yes</button>
                <button className={`zam-choice ${co2NeedsReport === false ? "selected" : ""}`} onClick={() => setCo2NeedsReport(false)} type="button" aria-pressed={co2NeedsReport === false}>No</button>
              </div>
              {co2NeedsReport && <div className="zam-form-grid"><label>Name of person reporting<input className="form-control" value={co2Reporter} onChange={(event) => setCo2Reporter(event.target.value)} /></label><label>Time reported<TimeInput value={co2ReportedTime} onChange={setCo2ReportedTime} placeholder="Enter time" /></label></div>}
              <button className="action-button primary zam-save-button" type="button" onClick={saveCo2Log} disabled={co2Saving}>{co2Saving ? "Saving…" : "Save CO₂ reading"}</button>
              <h4>Reading history</h4>
              <div className="zam-history-list">
                {co2Logs.length === 0 && <div className="muted">No readings saved yet.</div>}
                {co2Logs.map((entry) => <article className="zam-history-card" key={entry.id}><strong>{entry.date} · {entry.rink} · {entry.readingTime}</strong><div>CO₂ reading: {entry.reading} · Report needed: {entry.needsReport ? "Yes" : "No"}</div>{entry.needsReport && <div>Reported by {entry.reporter} · {entry.reportedTime}</div>}</article>)}
              </div>
            </section>
            <section className="zam-section">
              <h3>Zamboni mileage</h3>
              <label>Employee name<input className="form-control" value={zamEmployee} onChange={(event) => setZamEmployee(event.target.value)} autoComplete="name" /></label>
              <div className="zam-machine-grid">
                {(["Zamboni 1", "Zamboni 2"] as const).map((machine) => <div className="zam-machine-card" key={machine}><h4>{machine}</h4><label>Mileage<input className="form-control" inputMode="decimal" value={mileageValues[machine]} onChange={(event) => setMileageValues((values) => ({ ...values, [machine]: event.target.value }))} /></label><button className="action-button primary" type="button" onClick={() => saveMileage(machine)}>Save mileage</button>{mileageLogs.filter((entry) => entry.date === today() && entry.zamboni === machine).map((entry) => <small key={entry.id}>Saved {entry.mileage} · {entry.employee} · {new Date(entry.createdAt).toLocaleTimeString()}</small>)}</div>)}
              </div>
            </section>
            <section className="zam-section">
              <h3>Zamboni wipe-down</h3>
              <div className="zam-machine-grid">
                {(["Zamboni 1", "Zamboni 2"] as const).map((machine) => { const done = wipeDownLogs.find((entry) => entry.date === today() && entry.zamboni === machine); return <div className="zam-machine-card" key={machine}><h4>{machine}</h4><button className="action-button primary" type="button" disabled={Boolean(done)} onClick={() => completeWipeDown(machine)}>{done ? "Wipe-down complete" : "Mark wipe-down complete"}</button>{done && <small>{done.employee} · {new Date(done.completedAt).toLocaleTimeString()}</small>}</div>; })}
              </div>
            </section>

            <p className="demo-label">Records are stored in this browser on this device and do not sync between devices.</p>
          </section>
        </div>
      )}

      {showZamMaintenance && (
        <div className="zam-log-backdrop" onClick={() => setShowZamMaintenance(false)}>
          <section className="zam-log-dialog maintenance-dialog" role="dialog" aria-modal="true" aria-labelledby="zam-maintenance-title" onClick={(event) => event.stopPropagation()}>
            <div className="section-header zam-log-header">
              <div><h2 id="zam-maintenance-title">Zam Maintenance</h2><div className="task-meta">Daily equipment record</div></div>
              <button className="action-button" onClick={() => setShowZamMaintenance(false)} type="button">Close</button>
            </div>
            {zamMessage && <p className="save-confirmation" role="status">{zamMessage}</p>}
            <div className="zam-section">
              <h3>Select Zamboni <span className="required-mark">Required</span></h3>
              <div className="zam-rink-picks">
                {(["Dolores", "Montini"] as const).map((machine) => <button className={`zam-choice ${maintenanceMachine === machine ? "selected" : ""}`} key={machine} type="button" aria-pressed={maintenanceMachine === machine} onClick={() => setMaintenanceMachine(machine)}>{machine}</button>)}
              </div>
            </div>
            <div className="zam-section">
              <h3>Wipe-down</h3>
              <div className="zam-field-label">Was the Zamboni wiped down? <span className="required-mark">Required</span></div>
              <div className="zam-rink-picks">{([true, false] as const).map((value) => <button key={String(value)} className={`zam-choice ${maintenanceWipeDown === value ? "selected" : ""}`} type="button" aria-pressed={maintenanceWipeDown === value} onClick={() => setMaintenanceWipeDown(value)}>{value ? "Yes" : "No"}</button>)}</div>
            </div>
            <div className="zam-section">
              <h3>Daily Maintenance</h3>
              <div className="zam-field-label">Was daily maintenance completed? <span className="required-mark">Required</span></div>
              <div className="zam-rink-picks">{([true, false] as const).map((value) => <button key={String(value)} className={`zam-choice ${maintenanceDailyDone === value ? "selected" : ""}`} type="button" aria-pressed={maintenanceDailyDone === value} onClick={() => setMaintenanceDailyDone(value)}>{value ? "Yes" : "No"}</button>)}</div>
              <label>Notes<textarea className="form-control" rows={3} value={maintenanceDailyNotes} onChange={(event) => setMaintenanceDailyNotes(event.target.value)} placeholder="Anything incomplete or needing attention" /></label>
            </div>
            <div className="zam-section">
              <h3>Oil Checks</h3>
              <div className="zam-field-label">Was the oil check completed? <span className="required-mark">Required</span></div>
              <div className="zam-rink-picks">{([true, false] as const).map((value) => <button key={String(value)} className={`zam-choice ${maintenanceOilDone === value ? "selected" : ""}`} type="button" aria-pressed={maintenanceOilDone === value} onClick={() => setMaintenanceOilDone(value)}>{value ? "Yes" : "No"}</button>)}</div>
              <label>Observations<textarea className="form-control" rows={3} value={maintenanceOilNotes} onChange={(event) => setMaintenanceOilNotes(event.target.value)} placeholder="Observations, low oil, leaks, or other issues noticed" /></label>
            </div>
            <div className="zam-section">
              <h3>Additional Notes</h3>
              <textarea className="form-control maintenance-additional-notes" rows={4} value={maintenanceAdditionalNotes} onChange={(event) => setMaintenanceAdditionalNotes(event.target.value)} aria-label="Additional Notes" placeholder="Anything else to report" />
            </div>
            <div className="zam-section">
              <h3>Employee sign-off</h3>
              <div className="zam-form-grid">
                <label>Employee Name <span className="required-mark">Required</span><input className="form-control" value={maintenanceEmployee} onChange={(event) => setMaintenanceEmployee(event.target.value)} autoComplete="name" /></label>
                <label>Date <span className="required-mark">Required</span><input className="form-control" type="date" value={maintenanceDate} onChange={(event) => setMaintenanceDate(event.target.value)} required /></label>
              </div>
              <button className="action-button primary zam-save-button" type="button" onClick={saveMaintenanceRecord} disabled={maintenanceSaving}>{maintenanceSaving ? "Saving…" : "Save Maintenance Record"}</button>
            </div>
            <div className="zam-section">
              <h3>Maintenance History</h3>
              <div className="zam-history-list maintenance-history-list">
                {maintenanceLogs.length === 0 && <div className="muted">No maintenance records saved yet.</div>}
                {maintenanceLogs.map((entry) => "machine" in entry ? (
                  <details className="zam-history-card maintenance-history-card" key={entry.id}>
                    <summary><strong>{entry.date} · {entry.machine}</strong><span>{entry.employee} · {entry.dailyMaintenance ? "Daily maintenance complete" : "Daily maintenance not complete"}</span></summary>
                    <div>Wipe-down: {entry.wipeDown ? "Yes" : "No"} · Daily maintenance: {entry.dailyMaintenance ? "Yes" : "No"} · Oil check: {entry.oilCheck ? "Yes" : "No"}</div>
                    {entry.dailyMaintenanceNotes && <div>Daily maintenance notes: {entry.dailyMaintenanceNotes}</div>}
                    {entry.oilNotes && <div>Oil observations: {entry.oilNotes}</div>}
                    {entry.additionalNotes && <div>Additional notes: {entry.additionalNotes}</div>}
                    <div>Saved {new Date(entry.completedAt).toLocaleString()}</div>
                  </details>
                ) : (
                  <details className="zam-history-card maintenance-history-card" key={entry.id}>
                    <summary><strong>{entry.date} · Previous checklist entry</strong><span>{entry.employee}</span></summary>
                    {entry.items.map((item, index) => <div key={index}>{item.checked ? "☑" : "☐"} {item.label}</div>)}
                    {entry.notes && <div>{entry.notes}</div>}
                    <div>Saved {new Date(entry.createdAt).toLocaleString()}</div>
                  </details>
                ))}
              </div>
            </div>
            <p className="demo-label">Records are stored in this browser and are read-only after saving.</p>
          </section>
        </div>
      )}

      {showZamboni && (

        <div

          style={{

            position: "fixed",

            inset: 0,

            zIndex: 30,

            display: "grid",

            placeItems: "center",

            padding: 14,

            background: "#24372d77",

          }}

        >

          <section

            role="dialog"

            aria-modal="true"

            aria-labelledby="zamboni-title"

            style={{

              width: "min(100%, 440px)",

              maxHeight: "90vh",

              overflowY: "auto",

              background: "#fffefa",

              borderRadius: 14,

              padding: 16,

              display: "grid",

              gap: 11,

            }}

          >

            <div className="section-header">

              <h2 id="zamboni-title">Record ice maintenance</h2>

              <button

                className="action-button"

                onClick={() => setShowZamboni(false)}

                type="button"

              >

                Close

              </button>

            </div>



            <label>
            Facility / rink
            <select className="form-control" value={selectedRink} onChange={(event) => setSelectedRink(event.target.value)}>
              <option>Monitni</option>
              <option>Nieuwendyk</option>
            </select>
          </label>

          <label>
            Time of cut
            <TimeInput type="time" value={cutTime} onChange={setCutTime} required aria-label="Time of cut" />
          </label>

          <label>
            Amount cut (optional)
            <select className="form-control" value={cutAmount} onChange={(event) => setCutAmount(event.target.value)}>
              <option value="">Not recorded</option>
              {fractions.filter((value) => value !== "").map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>

          <label>
            Water used
            <select className="form-control" value={waterAmount} onChange={(event) => setWaterAmount(event.target.value)}>
              <option value="">Not recorded</option>
              {fractions.filter((value) => value !== "").map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>

          <label>
            Zamboni
            <select className="form-control" value={selectedZamboni} onChange={(event) => setSelectedZamboni(event.target.value)}>
              <option>Zamboni 1</option>
              <option>Zamboni 2</option>
            </select>
          </label>

          <label>
            Maintenance performed
            <select className="form-control" value={maintenanceType} onChange={(event) => setMaintenanceType(event.target.value)}>
              {maintenanceOptions.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>

          <label className="fuel-checkbox">
            <input type="checkbox" checked={fuelTankReplaced} onChange={(event) => setFuelTankReplaced(event.target.checked)} />
            Driver replaced the fuel tank
          </label>

          <label>
            Notes (optional)
            <textarea className="form-control" value={entryNotes} onChange={(event) => setEntryNotes(event.target.value)} rows={3} placeholder="Notes for this entry" />
          </label>

          <label>
            Driver name
            <input className="form-control" value={driver} onChange={(event) => setDriver(event.target.value)} placeholder="Enter driver name" autoComplete="name" />
          </label>

            <button
            className="action-button primary save-entry"
            onClick={submitZamboni}
            disabled={savingEntry}

              type="button"

            >

              Save Entry

            </button>

            <p className="demo-label">Entries are stored locally on this tablet and do not sync between devices.</p>

          </section>

        </div>

      )}

      {showCompressorLogs && <CompressorRoomLogs onClose={() => setShowCompressorLogs(false)} onLogSaved={refreshCompressorShiftStatuses} />}

      <section className="panel completed-task-panel" aria-labelledby="recent-completed-heading">
        <div className="section-header">
          <h2 id="recent-completed-heading">Completed tasks · past 24 hours</h2>
          <span className="task-meta">{recentCompletedTasks.length}</span>
        </div>
        {taskLoadState === "loading" && <div className="muted" role="status">Loading completed tasks…</div>}
        {taskLoadState === "loaded" && recentCompletedTasks.length === 0 && (
          <div className="muted">No tasks completed in the past 24 hours.</div>
        )}
        <div className="completed-task-list">
          {recentCompletedTasks.map((task) => (
            <article className="completed-task-row" key={task.id}>
              <button
                className="completed-task-open"
                type="button"
                onClick={() => { setSelectedTaskId(task.id); setCompletionName(""); setCompletionNote(""); }}
              >
                <strong>{task.title}</strong>
                <span>
                  Completed by {task.completedBy || "Employee"}
                  {task.completedAt ? ` · ${formatTime(task.completedAt)}` : ""}
                </span>
              </button>
              <button
                className="action-button"
                type="button"
                onClick={() => void restoreTask(task)}
                disabled={taskSaving}
              >
                {taskSaving ? "Saving…" : "Move to active"}
              </button>
            </article>
          ))}
        </div>
      </section>

    </main>

  );

}
