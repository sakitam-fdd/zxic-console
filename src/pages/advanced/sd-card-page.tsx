import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  File as FileIcon,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  LogIn,
  Pencil,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  Usb,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { EmptyState, HelpCard, PageHeader, SettingsCard, SettingsLayout } from "@/components/page";
import {
  Badge,
  Button,
  buttonVariants,
  FormField,
  Input,
  NativeSelectWrap,
  Progress,
  Select,
  Switch,
} from "@/components/ui/primitives";
import { submitDevice } from "@/features/device/actions";
import { baseUrl, getApi, getValues, postApi, uploadSdFile } from "@/features/device/api";
import { useConfirm } from "@/features/feedback/confirm-provider";
import { cn, formatBytes } from "@/lib/utils";

const SD_BASE_PATH = "/mmc2";
const PAGE_SIZE = 10;
const INVALID_NAME_CHARS = /[\\/:*?"<>|]/;

interface SdConfig {
  sdModeOption: string;
  sdCardState: string;
  shareStatus: string;
  shareAuth: string;
  shareFile: string;
}

interface SdFileEntry {
  fileName: string;
  attribute: string;
  size: number;
  lastUpdateTime: string | number;
}

interface CardCapacity {
  totalBytes: number;
  availableBytes: number;
}

function normalizePath(path: string) {
  const cleaned = path.replace(/\/+/g, "/").replace(/\/+$/, "");
  return cleaned || "/";
}

function formatSdTimestamps() {
  const now = new Date();
  const pad = (v: number) => String(v).padStart(2, "0");
  const path_SD_CARD_time = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  const tzOffsetSec = now.getTimezoneOffset() * 60;
  const path_SD_CARD_time_unix = Math.round((now.getTime() - tzOffsetSec * 1000) / 1000);
  return { path_SD_CARD_time, path_SD_CARD_time_unix };
}

function formatFileTimestamp(raw?: string | number) {
  if (raw === undefined || raw === null || raw === "") return "—";
  const numeric = Number(raw);
  if (!Number.isFinite(numeric) || numeric <= 0) return String(raw);
  const localMs = (numeric + new Date().getTimezoneOffset() * 60) * 1000;
  const date = new Date(localMs);
  if (Number.isNaN(date.getTime())) return String(raw);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function validateEntryName(name: string, parentDir: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "名称不能为空";
  if (trimmed === "." || trimmed === "..") return "名称不能为 . 或 ..";
  if (trimmed.length > 25) return "文件或文件夹名称不能超过 25 个字符";
  if (INVALID_NAME_CHARS.test(trimmed)) return '名称不能包含 \\ / : * ? " < > | 等特殊字符';
  if (`${parentDir}/${trimmed}`.length > 200) return "完整路径长度超过 200 个字符限制";
  return null;
}

function isProtectedShareAncestor(
  targetFullPath: string,
  shareEnabled: boolean,
  shareFile: string,
) {
  const normalizedShare = normalizePath(shareFile);
  const normalizedTarget = normalizePath(targetFullPath);
  if (!shareEnabled || normalizedShare === SD_BASE_PATH || normalizedShare === "/") {
    return false;
  }
  return `${normalizedShare}/`.startsWith(`${normalizedTarget}/`);
}

function buildDownloadHref(fullPath: string) {
  const encoded = fullPath
    .split("/")
    .map((segment, index) => (index === 0 && segment === "" ? "" : encodeURIComponent(segment)))
    .join("/");
  return `${baseUrl()}${encoded}`;
}

function subPathFromShareFile(shareFile: string) {
  const normalized = normalizePath(shareFile || SD_BASE_PATH);
  if (normalized === SD_BASE_PATH || normalized === "/") return "/";
  if (normalized.startsWith(SD_BASE_PATH)) {
    return normalized.slice(SD_BASE_PATH.length) || "/";
  }
  return normalized.startsWith("/") ? normalized : `/${normalized}`;
}

async function fetchSdConfig(): Promise<SdConfig> {
  const data = await getValues(
    [
      "sdcard_mode_option",
      "sd_card_state",
      "HTTP_SHARE_STATUS",
      "HTTP_SHARE_WR_AUTH",
      "HTTP_SHARE_FILE",
    ],
    true,
  );
  return {
    sdModeOption: data.sdcard_mode_option || "0",
    sdCardState: data.sd_card_state || "0",
    shareStatus: data.HTTP_SHARE_STATUS || "Disabled",
    shareAuth: data.HTTP_SHARE_WR_AUTH || "readOnly",
    shareFile: data.HTTP_SHARE_FILE || `${SD_BASE_PATH}/`,
  };
}

function SdFileBrowser({
  rootPath,
  readOnly,
  shareEnabled,
  shareFile,
}: {
  rootPath: string;
  readOnly: boolean;
  shareEnabled: boolean;
  shareFile: string;
}) {
  const normalizedRoot = useMemo(() => normalizePath(rootPath || SD_BASE_PATH), [rootPath]);
  const [relPath, setRelPath] = useState("");
  const [page, setPage] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [entries, setEntries] = useState<SdFileEntry[]>([]);
  const [capacity, setCapacity] = useState<CardCapacity | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState<SdFileEntry | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const confirm = useConfirm();

  const currentFullPath = useMemo(
    () => (relPath ? `${normalizedRoot}/${relPath}` : normalizedRoot),
    [normalizedRoot, relPath],
  );

  const loadCapacity = useCallback(async () => {
    try {
      const cap = await getApi("cmd=HTTPSHARE_GETCARD_VALUE", true);
      if (cap.result === "no_sdcard") {
        setCapacity(null);
        return;
      }
      const totalBlocks = Number(cap.sd_card_total_size || 0);
      const availBlocks = Number(cap.sd_card_avi_space || 0);
      if (Number.isFinite(totalBlocks) && totalBlocks > 0) {
        setCapacity({
          totalBytes: totalBlocks * 32 * 1024,
          availableBytes: Number.isFinite(availBlocks) ? availBlocks * 32 * 1024 : 0,
        });
      }
    } catch {
      // ignore capacity query failure
    }
  }, []);

  const loadDirectory = useCallback(
    async (targetRel: string, targetPage: number) => {
      setLoading(true);
      const fullPath = targetRel ? `${normalizedRoot}/${targetRel}` : normalizedRoot;
      try {
        const res = await postApi({
          goformId: "HTTPSHARE_ENTERFOLD",
          path_SD_CARD: fullPath,
          indexPage: targetPage,
        });
        const rawResult = (res as unknown as { result?: unknown }).result;
        if (rawResult === "failure") {
          throw new Error("获取目录内容失败");
        }
        if (rawResult === "no_sdcard") {
          throw new Error("未检测到 SD 卡");
        }
        const payload =
          rawResult && typeof rawResult === "object"
            ? (rawResult as {
                totalRecord?: number | string;
                fileInfo?: Array<Record<string, unknown>>;
              })
            : {};
        const list = Array.isArray(payload.fileInfo)
          ? payload.fileInfo
              .filter((item) => Boolean(item.fileName))
              .map((item) => ({
                fileName: String(item.fileName || ""),
                attribute: String(item.attribute || "file"),
                size: Number(item.size || 0),
                lastUpdateTime: (item.lastUpdateTime as string | number) ?? "",
              }))
          : [];
        setEntries(list);
        setTotalRecords(Number(payload.totalRecord || list.length));
        setRelPath(targetRel);
        setPage(targetPage);
        setSelectedNames([]);
        void loadCapacity();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "目录加载失败");
      } finally {
        setLoading(false);
      }
    },
    [loadCapacity, normalizedRoot],
  );

  useEffect(() => {
    setRelPath("");
    void loadDirectory("", 1);
  }, [loadDirectory]);

  function enterFolder(name: string) {
    const nextRel = relPath ? `${relPath}/${name}` : name;
    void loadDirectory(nextRel, 1);
  }

  function goBack() {
    if (!relPath) return;
    const idx = relPath.lastIndexOf("/");
    void loadDirectory(idx >= 0 ? relPath.slice(0, idx) : "", 1);
  }

  function toggleSelect(name: string) {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    );
  }

  function toggleSelectAll() {
    if (!entries.length) return;
    if (selectedNames.length === entries.length) {
      setSelectedNames([]);
    } else {
      setSelectedNames(entries.map((entry) => entry.fileName));
    }
  }

  async function createFolder(event: React.FormEvent) {
    event.preventDefault();
    const validationError = validateEntryName(newFolderName, currentFullPath);
    if (validationError) {
      toast.error(validationError);
      return;
    }
    const folderName = newFolderName.trim();
    const targetPath = `${currentFullPath}/${folderName}`;
    setBusy(true);
    try {
      const check = await postApi({
        goformId: "GOFORM_HTTPSHARE_CHECK_FILE",
        path_SD_CARD: targetPath,
      });
      if (check.result === "no_sdcard") throw new Error("未检测到 SD 卡");
      if (check.result === "exist") throw new Error("同名文件或文件夹已存在");

      const { path_SD_CARD_time, path_SD_CARD_time_unix } = formatSdTimestamps();
      const created = await postApi({
        goformId: "HTTPSHARE_NEW",
        path_SD_CARD: targetPath,
        path_SD_CARD_time,
        path_SD_CARD_time_unix,
      });
      if (created.result === "failure") throw new Error("创建文件夹失败");
      toast.success(`文件夹“${folderName}”已创建`);
      setNewFolderName("");
      setShowNewFolder(false);
      await loadDirectory(relPath, 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    } finally {
      setBusy(false);
    }
  }

  function openRename(entry: SdFileEntry) {
    const fullPath = `${currentFullPath}/${entry.fileName}`;
    if (isProtectedShareAncestor(fullPath, shareEnabled, shareFile)) {
      toast.error("当前目录或其子目录正用于访客 HTTP 共享，无法重命名");
      return;
    }
    setRenameTarget(entry);
    setRenameValue(entry.fileName);
  }

  async function confirmRename(event: React.FormEvent) {
    event.preventDefault();
    if (!renameTarget) return;
    const validationError = validateEntryName(renameValue, currentFullPath);
    if (validationError) {
      toast.error(validationError);
      return;
    }
    const nextName = renameValue.trim();
    if (nextName === renameTarget.fileName) {
      setRenameTarget(null);
      return;
    }
    const oldPath = `${currentFullPath}/${renameTarget.fileName}`;
    const newPath = `${currentFullPath}/${nextName}`;
    setBusy(true);
    try {
      const check = await postApi({
        goformId: "GOFORM_HTTPSHARE_CHECK_FILE",
        path_SD_CARD: newPath,
      });
      if (check.result === "no_sdcard") throw new Error("未检测到 SD 卡");
      if (check.result === "exist") throw new Error("目标名称已存在");

      const { path_SD_CARD_time, path_SD_CARD_time_unix } = formatSdTimestamps();
      const res = await postApi({
        goformId: "HTTPSHARE_FILE_RENAME",
        path_SD_CARD: currentFullPath,
        OLD_NAME_SD_CARD: oldPath,
        NEW_NAME_SD_CARD: newPath,
        path_SD_CARD_time,
        path_SD_CARD_time_unix,
      });
      if (res.result !== "success" && res.result !== "0") {
        throw new Error(String(res.result || "重命名失败"));
      }
      toast.success("重命名成功");
      setRenameTarget(null);
      await loadDirectory(relPath, page);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重命名失败");
    } finally {
      setBusy(false);
    }
  }

  async function deleteEntries(names: string[]) {
    if (!names.length) return;
    for (const name of names) {
      if (isProtectedShareAncestor(`${currentFullPath}/${name}`, shareEnabled, shareFile)) {
        toast.error(`“${name}”包含当前共享目录，请先修改共享路径后再删除`);
        return;
      }
    }
    if (
      !(await confirm({
        title: `删除选中的 ${names.length} 项？`,
        description:
          names.length === 1
            ? `将永久删除“${names[0]}”。`
            : `将永久删除 ${names.slice(0, 3).join("、")}${names.length > 3 ? " 等文件/文件夹" : ""}。`,
        confirmLabel: "确认删除",
        destructive: true,
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      const { path_SD_CARD_time, path_SD_CARD_time_unix } = formatSdTimestamps();
      const res = await postApi({
        goformId: "HTTPSHARE_DEL",
        path_SD_CARD: currentFullPath,
        name_SD_CARD: names.map((n) => `${n}*`).join(""),
        path_SD_CARD_time,
        path_SD_CARD_time_unix,
      });
      if (res.result === "failure") throw new Error("删除失败");
      if (res.result === "no_sdcard") throw new Error("未检测到 SD 卡");
      if (res.result === "processing") throw new Error("文件正在处理中，请稍后再试");
      toast.success("已删除");
      await loadDirectory(relPath, 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(event: React.FormEvent) {
    event.preventDefault();
    if (!uploadFile) {
      toast.error("请先选择要上传的文件");
      return;
    }
    const nameError = validateEntryName(uploadFile.name, currentFullPath);
    if (nameError) {
      toast.error(nameError);
      return;
    }
    if (capacity && uploadFile.size > capacity.availableBytes) {
      toast.error("SD 卡剩余空间不足，无法上传该文件");
      return;
    }
    const targetPath = `${currentFullPath}/${uploadFile.name}`;
    setBusy(true);
    try {
      const check = await postApi({
        goformId: "GOFORM_HTTPSHARE_CHECK_FILE",
        path_SD_CARD: targetPath,
      });
      if (check.result === "no_sdcard") throw new Error("未检测到 SD 卡");
      if (check.result === "exist") throw new Error("当前目录已存在同名文件，请先重命名或删除");
      if (check.result === "processing") throw new Error("设备正在传输文件，请稍后再试");

      const { path_SD_CARD_time, path_SD_CARD_time_unix } = formatSdTimestamps();
      await uploadSdFile(uploadFile, currentFullPath, path_SD_CARD_time, path_SD_CARD_time_unix);
      toast.success(`文件“${uploadFile.name}”上传成功`);
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadDirectory(relPath, 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "上传失败");
    } finally {
      setBusy(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(totalRecords / PAGE_SIZE));
  const usedBytes = capacity ? Math.max(0, capacity.totalBytes - capacity.availableBytes) : 0;
  const usedPercent =
    capacity && capacity.totalBytes > 0
      ? Math.min(100, Math.round((usedBytes / capacity.totalBytes) * 100))
      : 0;

  return (
    <SettingsCard
      title="文件浏览器"
      description={`当前路径：${currentFullPath}`}
      loading={loading}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {relPath ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadDirectory("", 1)}
              >
                <Home />
                根目录
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={goBack}>
                <ChevronLeft />
                上级
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadDirectory(relPath, page)}
            loading={loading}
          >
            <RefreshCw />
            刷新
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {capacity ? (
          <div className="rounded-xl border border-border bg-muted/30 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium">存储空间使用情况</span>
              <span className="font-mono tabular-nums text-muted-foreground">
                已用 {formatBytes(usedBytes)} / 共 {formatBytes(capacity.totalBytes)}（剩余{" "}
                {formatBytes(capacity.availableBytes)}）
              </span>
            </div>
            <Progress value={usedPercent} className="mt-2" />
          </div>
        ) : null}

        {!readOnly ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowNewFolder((prev) => !prev)}
                disabled={busy}
              >
                <FolderPlus />
                新建文件夹
              </Button>
              {selectedNames.length ? (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => void deleteEntries(selectedNames)}
                  loading={busy}
                >
                  <Trash2 />
                  删除所选（{selectedNames.length}）
                </Button>
              ) : null}
            </div>
            <form
              onSubmit={handleUpload}
              className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center"
            >
              <Input
                ref={fileInputRef}
                aria-label="选择要上传的文件"
                type="file"
                className="h-9 max-w-full py-1.5 text-xs sm:w-60"
                onChange={(event) => setUploadFile(event.target.files?.[0] || null)}
              />
              <Button
                type="submit"
                size="sm"
                className="sm:h-9"
                disabled={!uploadFile || busy}
                loading={busy}
              >
                <Upload />
                上传文件
              </Button>
            </form>
          </div>
        ) : null}

        {!readOnly && showNewFolder ? (
          <form
            onSubmit={createFolder}
            className="flex flex-col gap-2 rounded-xl border border-primary/25 bg-primary/5 p-3.5 sm:flex-row sm:items-center"
          >
            <Input
              aria-label="新文件夹名称"
              className="min-w-0 flex-1"
              value={newFolderName}
              maxLength={25}
              onChange={(event) => setNewFolderName(event.target.value)}
              placeholder="输入文件夹名称（不超过 25 字符）"
            />
            <div className="flex shrink-0 gap-2">
              <Button type="submit" loading={busy}>
                创建
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowNewFolder(false);
                  setNewFolderName("");
                }}
              >
                取消
              </Button>
            </div>
          </form>
        ) : null}

        {entries.length ? (
          <>
            {/* 移动端卡片列表 */}
            <div className="grid gap-3 md:hidden">
              {entries.map((entry) => {
                const isFolder = entry.attribute === "document";
                const fullPath = `${currentFullPath}/${entry.fileName}`;
                const checked = selectedNames.includes(entry.fileName);
                return (
                  <div
                    key={`m-${entry.fileName}`}
                    className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-4"
                  >
                    <div className="flex items-start gap-3">
                      {!readOnly ? (
                        <input
                          type="checkbox"
                          className="mt-1 size-4 rounded border-border accent-primary"
                          checked={checked}
                          onChange={() => toggleSelect(entry.fileName)}
                          aria-label={`选择 ${entry.fileName}`}
                        />
                      ) : null}
                      {isFolder ? (
                        <Folder className="mt-0.5 size-5 shrink-0 text-amber-500" />
                      ) : (
                        <FileIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                      )}
                      <div className="min-w-0 flex-1">
                        {isFolder ? (
                          <button
                            type="button"
                            onClick={() => enterFolder(entry.fileName)}
                            className="break-all text-left font-medium text-primary hover:underline"
                          >
                            {entry.fileName}
                          </button>
                        ) : (
                          <p className="break-all font-medium">{entry.fileName}</p>
                        )}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {isFolder ? "文件夹" : formatBytes(entry.size)} ·{" "}
                          {formatFileTimestamp(entry.lastUpdateTime)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border/60 pt-2.5">
                      {isFolder ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => enterFolder(entry.fileName)}
                        >
                          打开目录
                        </Button>
                      ) : (
                        <a
                          href={buildDownloadHref(fullPath)}
                          target="_blank"
                          rel="noreferrer"
                          download={entry.fileName}
                          className={buttonVariants({ size: "sm", variant: "outline" })}
                        >
                          <Download />
                          下载
                        </a>
                      )}
                      {!readOnly ? (
                        <>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => openRename(entry)}
                            aria-label={`重命名 ${entry.fileName}`}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => void deleteEntries([entry.fileName])}
                            aria-label={`删除 ${entry.fileName}`}
                          >
                            <Trash2 />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 桌面端表格 */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    {!readOnly ? (
                      <th className="w-10 pb-3">
                        <input
                          type="checkbox"
                          className="size-4 rounded border-border accent-primary"
                          checked={entries.length > 0 && selectedNames.length === entries.length}
                          onChange={toggleSelectAll}
                          aria-label="全选当前页文件"
                        />
                      </th>
                    ) : null}
                    <th className="pb-3 font-medium">名称</th>
                    <th className="pb-3 font-medium">大小</th>
                    <th className="pb-3 font-medium">更新时间</th>
                    <th className="pb-3 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {entries.map((entry) => {
                    const isFolder = entry.attribute === "document";
                    const fullPath = `${currentFullPath}/${entry.fileName}`;
                    const checked = selectedNames.includes(entry.fileName);
                    return (
                      <tr key={entry.fileName}>
                        {!readOnly ? (
                          <td className="py-3.5">
                            <input
                              type="checkbox"
                              className="size-4 rounded border-border accent-primary"
                              checked={checked}
                              onChange={() => toggleSelect(entry.fileName)}
                              aria-label={`选择 ${entry.fileName}`}
                            />
                          </td>
                        ) : null}
                        <td className="py-3.5">
                          <div className="flex items-center gap-2.5">
                            {isFolder ? (
                              <Folder className="size-4 shrink-0 text-amber-500" />
                            ) : (
                              <FileIcon className="size-4 shrink-0 text-primary" />
                            )}
                            {isFolder ? (
                              <button
                                type="button"
                                onClick={() => enterFolder(entry.fileName)}
                                className="break-all text-left font-medium text-primary hover:underline"
                              >
                                {entry.fileName}
                              </button>
                            ) : (
                              <span className="break-all font-medium">{entry.fileName}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 font-mono text-xs text-muted-foreground">
                          {isFolder ? "文件夹" : formatBytes(entry.size)}
                        </td>
                        <td className="py-3.5 font-mono text-xs text-muted-foreground">
                          {formatFileTimestamp(entry.lastUpdateTime)}
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {!isFolder ? (
                              <a
                                href={buildDownloadHref(fullPath)}
                                target="_blank"
                                rel="noreferrer"
                                download={entry.fileName}
                                className={buttonVariants({ variant: "ghost", size: "icon" })}
                                aria-label={`下载 ${entry.fileName}`}
                              >
                                <Download />
                              </a>
                            ) : null}
                            {!readOnly ? (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openRename(entry)}
                                  aria-label={`重命名 ${entry.fileName}`}
                                >
                                  <Pencil />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="text-destructive"
                                  onClick={() => void deleteEntries([entry.fileName])}
                                  aria-label={`删除 ${entry.fileName}`}
                                >
                                  <Trash2 />
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>
                  共 {totalRecords} 项 · 第 {page} / {totalPages} 页
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page <= 1 || loading}
                    onClick={() => void loadDirectory(relPath, page - 1)}
                  >
                    <ChevronLeft />
                    上一页
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages || loading}
                    onClick={() => void loadDirectory(relPath, page + 1)}
                  >
                    下一页
                    <ChevronRight />
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <EmptyState
            title="当前目录为空"
            description={readOnly ? "该共享目录暂无文件。" : "可上传文件或创建新文件夹。"}
          />
        )}
      </div>

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        className="relative z-50"
      >
        <div className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <DialogTitle className="text-base font-semibold">
              重命名“{renameTarget?.fileName}”
            </DialogTitle>
            <form onSubmit={confirmRename} className="mt-4 grid gap-4">
              <FormField label="新名称" htmlFor="sd-rename-input">
                <Input
                  id="sd-rename-input"
                  maxLength={25}
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                />
              </FormField>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                  取消
                </Button>
                <Button type="submit" loading={busy}>
                  确认重命名
                </Button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </SettingsCard>
  );
}

/** SD 卡模式、HTTP 共享配置与文件管理 · 原厂 #sdcard + #httpshare */
export function SdCardPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<SdConfig>({
    sdModeOption: "1",
    sdCardState: "0",
    shareStatus: "Disabled",
    shareAuth: "readOnly",
    shareFile: `${SD_BASE_PATH}/`,
  });
  const [selectedMode, setSelectedMode] = useState<"http" | "usb">("http");
  const [shareEnabled, setShareEnabled] = useState(false);
  const [shareAuth, setShareAuth] = useState("readOnly");
  const [shareScope, setShareScope] = useState<"whole" | "custom">("whole");
  const [shareSubPath, setShareSubPath] = useState("/");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchSdConfig();
      setConfig(next);
      setSelectedMode(next.sdModeOption === "1" ? "http" : "usb");
      setShareEnabled(next.shareStatus === "Enabled");
      setShareAuth(next.shareAuth === "readWrite" ? "readWrite" : "readOnly");
      const sub = subPathFromShareFile(next.shareFile);
      setShareScope(sub === "/" ? "whole" : "custom");
      setShareSubPath(sub);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "SD 卡配置读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveMode(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await postApi({
        goformId: "HTTPSHARE_MODE_SET",
        mode_set: selectedMode === "http" ? "http_share_mode" : "usb_mode",
      });
      if (res.result === "processing") {
        toast.warning("当前正在使用 HTTP 文件共享，请先关闭或等待传输完成后再切换到 USB 模式");
        return;
      }
      if (res.result !== "success" && res.result !== "0") {
        throw new Error(
          selectedMode === "http" ? "切换到 HTTP 共享失败，设备可能不支持或未插卡" : "模式切换失败",
        );
      }
      toast.success(selectedMode === "http" ? "已切换为 HTTP 共享模式" : "已切换为 USB 读卡器模式");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "模式切换失败");
    } finally {
      setSaving(false);
    }
  }

  async function saveShareSettings(event: React.FormEvent) {
    event.preventDefault();
    const cleanedSub =
      shareScope === "whole"
        ? "/"
        : `/${shareSubPath.trim().replace(/^\/+/, "").replace(/\/+$/, "")}`;
    const fullShareFile = cleanedSub === "/" ? `${SD_BASE_PATH}/` : `${SD_BASE_PATH}${cleanedSub}`;

    setSaving(true);
    try {
      if (shareEnabled) {
        const check = await postApi({
          goformId: "GOFORM_HTTPSHARE_CHECK_FILE",
          path_SD_CARD: fullShareFile,
        });
        if (check.result === "no_sdcard") {
          throw new Error("未检测到 SD 卡");
        }
        if (check.result === "noexist") {
          throw new Error("指定的共享子目录不存在，请先在下方创建该目录");
        }
      }
      const res = await submitDevice(
        postApi({
          goformId: "HTTPSHARE_AUTH_SET",
          HTTP_SHARE_STATUS: shareEnabled ? "Enabled" : "Disabled",
          HTTP_SHARE_WR_AUTH: shareAuth,
          HTTP_SHARE_FILE: fullShareFile,
        }),
        "HTTP 共享设置已保存",
      );
      if (res.result === "no_sdcard") {
        throw new Error("未检测到 SD 卡");
      }
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "共享设置保存失败");
    } finally {
      setSaving(false);
    }
  }

  const sdReady = config.sdCardState === "1";
  const httpShareActive = config.sdModeOption === "1";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Storage & share"
        title="SD 卡与文件共享"
        description="切换 SD 卡访问模式、配置免登录访客共享权限，并在网页端管理存储卡文件。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={sdReady ? (httpShareActive ? "success" : "secondary") : "warning"}>
              {!sdReady ? "未检测到 SD 卡" : httpShareActive ? "HTTP 共享模式" : "USB 读卡器模式"}
            </Badge>
            <Button variant="outline" size="sm" onClick={load} loading={loading}>
              <RefreshCw />
              刷新状态
            </Button>
          </div>
        }
      />

      <SettingsLayout
        aside={
          <HelpCard>
            <p>HTTP 共享模式下，局域网设备可通过浏览器管理或浏览 SD 卡文件。</p>
            <p>USB 读卡器模式下，SD 卡由 USB 接口直接挂载给电脑，网页端无法同时访问文件。</p>
            <p>开启“免登录访客共享”后，未登录用户可从登录页进入受限共享目录。</p>
          </HelpCard>
        }
      >
        <SettingsCard
          title="存储卡运行模式"
          description="选择由控制台 HTTP 共享或经 USB 挂载给电脑"
          loading={loading}
        >
          <form onSubmit={saveMode} className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={selectedMode === "http"}
                onClick={() => setSelectedMode("http")}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-4 text-left transition",
                  selectedMode === "http"
                    ? "border-primary/50 bg-primary/8 ring-2 ring-primary/15"
                    : "border-border bg-background/55 hover:border-primary/30",
                )}
              >
                <HardDrive className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">HTTP 文件共享模式</p>
                  <p className="mt-1 text-xs text-muted-foreground">在网页端浏览、上传与下载文件</p>
                </div>
              </button>
              <button
                type="button"
                aria-pressed={selectedMode === "usb"}
                onClick={() => setSelectedMode("usb")}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-4 text-left transition",
                  selectedMode === "usb"
                    ? "border-primary/50 bg-primary/8 ring-2 ring-primary/15"
                    : "border-border bg-background/55 hover:border-primary/30",
                )}
              >
                <Usb className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">USB 读卡器模式</p>
                  <p className="mt-1 text-xs text-muted-foreground">通过 USB 线缆直接在电脑读写</p>
                </div>
              </button>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={saving} disabled={!sdReady}>
                <Save />
                应用模式
              </Button>
            </div>
          </form>
        </SettingsCard>

        <SettingsCard
          title="免登录 HTTP 共享权限"
          description="允许未登录控制台的局域网访客访问指定目录"
          loading={loading}
          actions={
            sdReady && httpShareActive && config.shareStatus === "Enabled" ? (
              <Link
                to="/httpshare-guest"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                打开访客视图
              </Link>
            ) : null
          }
        >
          <form onSubmit={saveShareSettings} className="grid gap-5">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">启用免登录访客共享</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  开启后在登录页提供 SD 卡共享入口
                </p>
              </div>
              <Switch
                label="启用免登录访客共享"
                checked={shareEnabled}
                disabled={saving || !sdReady || !httpShareActive}
                onCheckedChange={setShareEnabled}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="访客读写权限" htmlFor="sd-share-auth">
                <NativeSelectWrap>
                  <Select
                    id="sd-share-auth"
                    disabled={!shareEnabled || !sdReady || !httpShareActive}
                    value={shareAuth}
                    onChange={(event) => setShareAuth(event.target.value)}
                  >
                    <option value="readOnly">只读（仅浏览与下载）</option>
                    <option value="readWrite">读写（允许上传与删除）</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
              <FormField label="共享目录范围" htmlFor="sd-share-scope">
                <NativeSelectWrap>
                  <Select
                    id="sd-share-scope"
                    disabled={!shareEnabled || !sdReady || !httpShareActive}
                    value={shareScope}
                    onChange={(event) =>
                      setShareScope(event.target.value === "custom" ? "custom" : "whole")
                    }
                  >
                    <option value="whole">整张 SD 卡（/mmc2）</option>
                    <option value="custom">指定子目录</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
            </div>

            {shareScope === "custom" ? (
              <FormField
                label="共享子目录路径"
                htmlFor="sd-share-path"
                description="相对于 /mmc2 的目录路径，例如 /Share"
              >
                <Input
                  id="sd-share-path"
                  disabled={!shareEnabled || !sdReady || !httpShareActive}
                  value={shareSubPath}
                  onChange={(event) => setShareSubPath(event.target.value)}
                  placeholder="/Share"
                />
              </FormField>
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" loading={saving} disabled={!sdReady || !httpShareActive}>
                <Save />
                保存共享设置
              </Button>
            </div>
          </form>
        </SettingsCard>

        {sdReady && httpShareActive ? (
          <SdFileBrowser
            rootPath={SD_BASE_PATH}
            readOnly={false}
            shareEnabled={config.shareStatus === "Enabled"}
            shareFile={config.shareFile}
          />
        ) : (
          <SettingsCard title="文件浏览器">
            <EmptyState
              title={!sdReady ? "未检测到 SD 卡" : "当前处于 USB 读卡器模式"}
              description={
                !sdReady
                  ? "请先将存储卡插入设备后点击右上角“刷新状态”。"
                  : "请先在上方将运行模式切换为“HTTP 文件共享模式”，即可在网页端管理文件。"
              }
            />
          </SettingsCard>
        )}
      </SettingsLayout>
    </div>
  );
}

/** 免登录访客 SD 卡文件浏览器 · 原厂 #httpshare_guest */
export function GuestSdSharePage() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<SdConfig | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setConfig(await fetchSdConfig());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "共享状态读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const canBrowse =
    Boolean(config) &&
    config?.sdCardState === "1" &&
    config?.sdModeOption === "1" &&
    config?.shareStatus === "Enabled";

  return (
    <div className="min-h-dvh bg-[radial-gradient(circle_at_top_left,color-mix(in_oklch,var(--color-primary)_14%,transparent),transparent_42%),var(--color-background)]">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <BrandMark className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold tracking-tight">SD 卡文件共享</p>
              <p className="truncate text-xs text-muted-foreground">ZXIC Console · 访客模式</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" onClick={load} loading={loading}>
              <RefreshCw />
              刷新
            </Button>
            <Link to="/login" className={buttonVariants({ size: "sm" })}>
              <LogIn />
              返回登录
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {canBrowse && config ? (
          <SdFileBrowser
            rootPath={config.shareFile || SD_BASE_PATH}
            readOnly={config.shareAuth !== "readWrite"}
            shareEnabled
            shareFile={config.shareFile || SD_BASE_PATH}
          />
        ) : (
          <SettingsCard title="访客文件共享" loading={loading}>
            <EmptyState
              title="当前无法访问共享文件"
              description={
                config?.sdCardState !== "1"
                  ? "设备未检测到 SD 卡。"
                  : config.sdModeOption !== "1"
                    ? "设备当前处于 USB 读卡器模式，未启用 HTTP 共享。"
                    : "管理员尚未开启免登录 HTTP 文件共享。"
              }
              action={
                <Link to="/login" className={buttonVariants({ variant: "outline" })}>
                  <LogIn />
                  前往控制台登录
                </Link>
              }
            />
          </SettingsCard>
        )}
      </main>
    </div>
  );
}
