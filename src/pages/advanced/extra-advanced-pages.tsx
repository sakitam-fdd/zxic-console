import {
  CheckCircle2,
  Download,
  KeyRound,
  RefreshCw,
  Save,
  ShieldAlert,
  Upload,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HelpCard, PageHeader, SettingsCard, SettingsLayout } from "@/components/page";
import {
  Badge,
  Button,
  FormField,
  Input,
  NativeSelectWrap,
  PasswordInput,
  Progress,
  Select,
  Switch,
} from "@/components/ui/primitives";
import { submitDevice } from "@/features/device/actions";
import { baseUrl, getValues, postApi } from "@/features/device/api";
import { useDeviceStore } from "@/features/device/store";
import { useConfirm } from "@/features/feedback/confirm-provider";
import { formatBytes } from "@/lib/utils";

/** SIM PIN / PUK · 原厂 #pin_mode */
export function PinPage() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [modemState, setModemState] = useState("");
  const [pppStatus, setPppStatus] = useState("");
  const [pinTries, setPinTries] = useState("");
  const [pukTries, setPukTries] = useState("");

  // Card 1: 启用 / 关闭 PIN
  const [togglePin, setTogglePin] = useState("");
  // Card 2: 修改 PIN
  const [changeOldPin, setChangeOldPin] = useState("");
  const [changeNewPin, setChangeNewPin] = useState("");
  const [changeConfirmPin, setChangeConfirmPin] = useState("");
  // Card 3: 输入 PIN 解锁
  const [unlockPin, setUnlockPin] = useState("");
  // Card 4: PUK 解锁
  const [pukCode, setPukCode] = useState("");
  const [pukNewPin, setPukNewPin] = useState("");

  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getValues(
        ["pin_status", "pinnumber", "puknumber", "modem_main_state", "ppp_status"],
        true,
      );
      setStatus(data.pin_status || "");
      setPinTries(data.pinnumber || "");
      setPukTries(data.puknumber || "");
      setModemState(data.modem_main_state || "");
      setPppStatus(data.ppp_status || "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PIN 状态读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function enablePin() {
    if (!/^\d{4,8}$/.test(togglePin)) {
      toast.error("请输入 4–8 位 PIN 码");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({ goformId: "ENABLE_PIN", OldPinNumber: togglePin }),
        "PIN 码已启用",
      );
      setTogglePin("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "启用失败");
    } finally {
      setLoading(false);
    }
  }

  async function disablePin() {
    if (!/^\d{4,8}$/.test(togglePin)) {
      toast.error("请输入当前 PIN 码");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({ goformId: "DISABLE_PIN", OldPinNumber: togglePin }),
        "PIN 码已关闭",
      );
      setTogglePin("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "关闭失败");
    } finally {
      setLoading(false);
    }
  }

  async function changePin(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{4,8}$/.test(changeOldPin) || !/^\d{4,8}$/.test(changeNewPin)) {
      toast.error("当前 PIN 与新 PIN 均需为 4–8 位数字");
      return;
    }
    if (changeNewPin !== changeConfirmPin) {
      toast.error("两次输入的新 PIN 不一致");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ENABLE_PIN",
          OldPinNumber: changeOldPin,
          NewPinNumber: changeNewPin,
        }),
        "PIN 码已修改",
      );
      setChangeOldPin("");
      setChangeNewPin("");
      setChangeConfirmPin("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "修改失败");
    } finally {
      setLoading(false);
    }
  }

  async function enterPin(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{4,8}$/.test(unlockPin)) {
      toast.error("请输入 4–8 位有效 PIN 码");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(postApi({ goformId: "ENTER_PIN", PinNumber: unlockPin }), "PIN 已提交");
      setUnlockPin("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "解锁失败");
    } finally {
      setLoading(false);
    }
  }

  async function enterPuk(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{8}$/.test(pukCode) || !/^\d{4,8}$/.test(pukNewPin)) {
      toast.error("PUK 需为 8 位数字，新 PIN 需为 4–8 位数字");
      return;
    }
    if (
      !(await confirm({
        title: "确认提交 PUK 解锁？",
        description: `当前剩余 PUK 尝试次数：${pukTries || "未知"}。连续输错将永久锁定 SIM 卡。`,
        confirmLabel: "确认提交",
        destructive: true,
      }))
    ) {
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ENTER_PUK",
          PUKNumber: pukCode,
          PinNumber: pukNewPin,
        }),
        "PUK 已提交",
      );
      setPukCode("");
      setPukNewPin("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PUK 解锁失败");
    } finally {
      setLoading(false);
    }
  }

  const badgeMeta = (() => {
    if (modemState === "modem_waitpuk" || status === "2" || status === "puk_locked") {
      return { label: "需要输入 PUK", variant: "warning" as const };
    }
    if (modemState === "modem_waitpin" || status === "locked") {
      return { label: "需要输入 PIN", variant: "warning" as const };
    }
    if (modemState === "modem_sim_destroy") {
      return { label: "SIM 已永久锁定", variant: "destructive" as const };
    }
    if (status === "1") {
      return { label: "PIN 锁已开启", variant: "secondary" as const };
    }
    if (status === "0" || status === "unlocked") {
      return { label: "PIN 锁已关闭", variant: "success" as const };
    }
    return { label: status || "未知状态", variant: "outline" as const };
  })();

  const isDataConnected = pppStatus === "ppp_connected";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SIM security"
        title="PIN / PUK"
        description="启用、关闭或修改 SIM PIN 锁，并在锁定时输入 PIN 或 PUK 解锁。"
        actions={<Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>}
      />
      <SettingsLayout
        aside={
          <HelpCard title="谨慎操作">
            <p>连续输错 PIN / PUK 可能导致 SIM 永久锁定。</p>
            <p>
              剩余尝试次数：PIN {pinTries || "—"}，PUK {pukTries || "—"}。
            </p>
          </HelpCard>
        }
      >
        {isDataConnected ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs leading-5 text-amber-800 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              当前蜂窝数据处于已连接状态，若修改或关闭 PIN
              保护被设备拒绝，请先在首页断开数据连接后再操作。
            </span>
          </div>
        ) : null}

        <SettingsCard
          title="启用 / 关闭 PIN 保护"
          description={status === "1" ? "当前已开启开机 PIN 保护" : "当前未开启 PIN 保护"}
          loading={loading}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (status === "1") void disablePin();
              else void enablePin();
            }}
            className="grid gap-5"
          >
            <FormField label="当前 PIN 码" htmlFor="pin-toggle-input">
              <PasswordInput
                id="pin-toggle-input"
                inputMode="numeric"
                maxLength={8}
                value={togglePin}
                onChange={(event) => setTogglePin(event.target.value)}
                placeholder="4–8 位数字"
              />
            </FormField>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={disablePin} loading={loading}>
                关闭 PIN
              </Button>
              <Button type="button" onClick={enablePin} loading={loading}>
                <KeyRound />
                启用 PIN
              </Button>
            </div>
          </form>
        </SettingsCard>

        <SettingsCard
          title="修改 PIN"
          description="需验证当前 PIN 码并输入新 PIN 码"
          loading={loading}
        >
          <form onSubmit={changePin} className="grid gap-4">
            <FormField label="当前 PIN 码" htmlFor="pin-change-old">
              <PasswordInput
                id="pin-change-old"
                inputMode="numeric"
                maxLength={8}
                value={changeOldPin}
                onChange={(event) => setChangeOldPin(event.target.value)}
                placeholder="4–8 位数字"
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="新 PIN" htmlFor="pin-change-new">
                <PasswordInput
                  id="pin-change-new"
                  inputMode="numeric"
                  maxLength={8}
                  value={changeNewPin}
                  onChange={(event) => setChangeNewPin(event.target.value)}
                  placeholder="4–8 位数字"
                />
              </FormField>
              <FormField label="确认新 PIN" htmlFor="pin-change-confirm">
                <PasswordInput
                  id="pin-change-confirm"
                  inputMode="numeric"
                  maxLength={8}
                  value={changeConfirmPin}
                  onChange={(event) => setChangeConfirmPin(event.target.value)}
                  placeholder="再次输入新 PIN"
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Save />
                修改 PIN
              </Button>
            </div>
          </form>
        </SettingsCard>

        <SettingsCard
          title="输入 PIN 解锁"
          description={`剩余尝试次数：${pinTries || "—"}`}
          loading={loading}
        >
          <form onSubmit={enterPin} className="grid gap-5">
            <FormField label="PIN 码" htmlFor="enter-pin">
              <PasswordInput
                id="enter-pin"
                inputMode="numeric"
                maxLength={8}
                value={unlockPin}
                onChange={(event) => setUnlockPin(event.target.value)}
                placeholder="输入 SIM PIN 码"
              />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                提交 PIN
              </Button>
            </div>
          </form>
        </SettingsCard>

        <SettingsCard
          title="PUK 解锁"
          description={`剩余尝试次数：${pukTries || "—"} · 耗尽将永久锁定 SIM`}
          loading={loading}
        >
          <form onSubmit={enterPuk} className="grid gap-4">
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/8 p-3 text-xs text-amber-800 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              仅在设备提示需要 PUK 时使用，并准备好运营商提供的 8 位 PUK 与新 PIN。
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="PUK 码（8 位）" htmlFor="puk-code">
                <PasswordInput
                  id="puk-code"
                  inputMode="numeric"
                  maxLength={8}
                  value={pukCode}
                  onChange={(event) => setPukCode(event.target.value)}
                  placeholder="8 位 PUK 码"
                />
              </FormField>
              <FormField label="新 PIN（4–8 位）" htmlFor="puk-new-pin">
                <PasswordInput
                  id="puk-new-pin"
                  inputMode="numeric"
                  maxLength={8}
                  value={pukNewPin}
                  onChange={(event) => setPukNewPin(event.target.value)}
                  placeholder="设置新的 PIN"
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="destructive" loading={loading}>
                提交 PUK
              </Button>
            </div>
          </form>
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

const FOTA_VERSION_LABELS: Record<string, string> = {
  has_optional: "发现可选新版本",
  has_critical: "发现重要强制更新",
  already_has_pkg: "升级包已下载，待安装",
  already_has: "升级包已就绪",
  no_new_version: "当前已是最新版本",
  no_network: "无网络连接，无法检查更新",
  checking: "正在检查更新…",
};

const FOTA_PROGRESS_STATES = new Set([
  "downloading",
  "dl_processing",
  "upgrading",
  "installing",
  "checking",
]);

/** 系统在线升级 FOTA · 原厂 #fota */
export function FotaPage() {
  const updateType = useDeviceStore((state) => String(state.config.update_type || ""));
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    updateMode: "0",
    intervalDay: "7",
    allowRoaming: false,
    notice: true,
    newVersion: "",
    upgradeState: "",
    pkgTotalSize: 0,
    dlPkgSize: 0,
    versionName: "",
    versionFileSize: "",
    upgradeResult: "",
    deviceUpdateType: "",
  });
  const mounted = useRef(true);
  const confirm = useConfirm();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await getValues(
        [
          "fota_updateMode",
          "fota_updateIntervalDay",
          "fota_allowRoamingUpdate",
          "fota_new_version_state",
          "fota_current_upgrade_state",
          "upgrade_notice_flag",
          "fota_pkg_total_size",
          "fota_dl_pkg_size",
          "fota_version_name",
          "fota_version_file_size",
          "fota_upgrade_result",
        ],
        true,
      );
      if (!mounted.current) return;
      setForm((prev) => ({
        ...prev,
        updateMode: data.fota_updateMode || "0",
        intervalDay: data.fota_updateIntervalDay || "7",
        allowRoaming: data.fota_allowRoamingUpdate === "1",
        notice: data.upgrade_notice_flag !== "0",
        newVersion: data.fota_new_version_state || "",
        upgradeState: data.fota_current_upgrade_state || "",
        pkgTotalSize: Number(data.fota_pkg_total_size || 0),
        dlPkgSize: Number(data.fota_dl_pkg_size || 0),
        versionName: data.fota_version_name || "",
        versionFileSize: data.fota_version_file_size || "",
        upgradeResult: data.fota_upgrade_result || "",
      }));
    } catch (error) {
      if (!silent) {
        toast.error(error instanceof Error ? error.message : "升级信息读取失败");
      }
    } finally {
      if (!silent && mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const isBusyState = FOTA_PROGRESS_STATES.has(form.upgradeState) || form.newVersion === "checking";

  useEffect(() => {
    if (!isBusyState) return;
    const timer = window.setInterval(() => {
      void load(true);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isBusyState, load]);

  async function runFotaAction(op: "check" | "1" | "0" | "2", label: string) {
    if (op === "1" && form.newVersion === "already_has_pkg") {
      if (
        !(await confirm({
          title: "立即安装固件升级？",
          description: "升级期间设备将重启并短暂断网，请确保电量充足且勿断电。",
          confirmLabel: "开始升级",
        }))
      ) {
        return;
      }
    }
    if (op === "check") setChecking(true);
    else setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "IF_UPGRADE",
          select_op: op,
          ota_manual_check_roam_state: form.allowRoaming ? "1" : "0",
        }),
        label,
        { allowProcessing: true },
      );
      await load(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    } finally {
      if (mounted.current) {
        setChecking(false);
        setLoading(false);
      }
    }
  }

  async function acknowledgeResult() {
    setLoading(true);
    try {
      await submitDevice(postApi({ goformId: "RESULT_RESTORE" }), "已重置升级结果状态");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重置失败");
    } finally {
      setLoading(false);
    }
  }

  async function saveNotice(enabled: boolean) {
    setForm((value) => ({ ...value, notice: enabled }));
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "SET_UPGRADE_NOTICE",
          upgrade_notice_flag: enabled ? "1" : "0",
          notCallback: "true",
        }),
        enabled ? "升级通知已开启" : "升级通知已关闭",
      );
    } catch (error) {
      setForm((value) => ({ ...value, notice: !enabled }));
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setLoading(false);
    }
  }

  async function saveAutoSettings(event: React.FormEvent) {
    event.preventDefault();
    const interval = Number.parseInt(form.intervalDay, 10);
    if (form.updateMode === "1" && (!Number.isFinite(interval) || interval < 1)) {
      toast.error("检测间隔必须为大于 0 的整数天数");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "SetUpgAutoSetting",
          UpgMode: form.updateMode,
          UpgIntervalDay: form.intervalDay,
          UpgRoamPermission: form.allowRoaming ? "1" : "0",
        }),
        "自动升级设置已保存",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setLoading(false);
    }
  }

  async function uploadLocalFirmware(event: React.FormEvent) {
    event.preventDefault();
    if (!localFile) {
      toast.error("请选择固件文件");
      return;
    }
    if (
      !(await confirm({
        title: "上传并刷写本地固件？",
        description: `确认上传 ${localFile.name}（${formatBytes(localFile.size)}）？刷写过程切勿断电。`,
        confirmLabel: "开始上传",
      }))
    ) {
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", localFile);
      const response = await fetch(`${baseUrl()}/cgi-bin/upload/upload.cgi`, {
        method: "POST",
        body,
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`上传失败（HTTP ${response.status}）`);
      }
      toast.success("固件已上传，请留意设备升级与重启状态");
      setLocalFile(null);
      await load(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "上传失败");
    } finally {
      setUploading(false);
    }
  }

  const versionLabel = FOTA_VERSION_LABELS[form.newVersion] || form.newVersion || "未检测";
  const hasNewVersion =
    form.newVersion === "has_optional" ||
    form.newVersion === "has_critical" ||
    form.newVersion === "already_has_pkg";
  const isDownloading =
    form.upgradeState === "downloading" || form.upgradeState === "dl_processing";
  const downloadPercent =
    form.pkgTotalSize > 0
      ? Math.min(100, Math.round((form.dlPkgSize / form.pkgTotalSize) * 100))
      : 0;
  const effectiveLocalMode = updateType === "mifi_local";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Firmware OTA"
        title="系统升级"
        description="检查固件更新、下载安装新版本，并配置自动检测周期。"
        actions={
          <Button
            variant="outline"
            onClick={() => void runFotaAction("check", "已开始检查更新")}
            loading={checking}
          >
            <RefreshCw />
            检查更新
          </Button>
        }
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>检查更新会通过蜂窝或当前上网通路访问升级服务器。</p>
            <p>漫游环境下自动升级可能产生额外流量费用，建议谨慎开启。</p>
          </HelpCard>
        }
      >
        <SettingsCard
          title="升级状态"
          description={`当前阶段：${form.upgradeState || "空闲"}`}
          loading={loading || checking}
        >
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant={hasNewVersion ? "warning" : "secondary"}>{versionLabel}</Badge>
            {form.versionName ? (
              <span className="font-mono text-xs text-muted-foreground">
                目标版本：{form.versionName}
                {form.versionFileSize
                  ? `（${formatBytes(form.versionFileSize)}）`
                  : form.pkgTotalSize > 0
                    ? `（${formatBytes(form.pkgTotalSize)}）`
                    : ""}
              </span>
            ) : null}
          </div>

          {isDownloading ? (
            <div className="mt-4 space-y-2 rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">正在下载固件包…</span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {formatBytes(form.dlPkgSize)} / {formatBytes(form.pkgTotalSize)}（
                  {downloadPercent}%）
                </span>
              </div>
              <Progress value={downloadPercent} />
              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void runFotaAction("2", "已取消下载")}
                  loading={loading}
                >
                  <XCircle />
                  取消下载
                </Button>
              </div>
            </div>
          ) : null}

          {hasNewVersion && !isDownloading ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() =>
                  void runFotaAction(
                    "1",
                    form.newVersion === "already_has_pkg" ? "正在启动固件安装" : "正在下载固件更新",
                  )
                }
                loading={loading}
              >
                <Download />
                {form.newVersion === "already_has_pkg" ? "立即安装升级" : "下载更新"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void runFotaAction("0", "已忽略本次更新")}
                loading={loading}
              >
                暂不升级
              </Button>
            </div>
          ) : null}

          {form.upgradeResult && form.upgradeResult !== "0" ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 p-3.5 text-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-primary" />
                <span>升级结果：{form.upgradeResult}</span>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={acknowledgeResult}>
                确认并清除提示
              </Button>
            </div>
          ) : null}

          <div className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-border bg-background/55 p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">升级通知</p>
              <p className="mt-1 text-xs text-muted-foreground">有新版本时在控制台提示</p>
            </div>
            <Switch
              label="升级通知"
              checked={form.notice}
              disabled={loading}
              onCheckedChange={saveNotice}
            />
          </div>
        </SettingsCard>

        {effectiveLocalMode ? (
          <SettingsCard
            title="本地固件升级"
            description="上传固件包文件到设备并触发本地升级"
            loading={uploading}
          >
            <form onSubmit={uploadLocalFirmware} className="grid gap-4">
              <FormField label="选择固件文件" htmlFor="fota-local-file">
                <Input
                  id="fota-local-file"
                  type="file"
                  onChange={(event) => setLocalFile(event.target.files?.[0] || null)}
                />
              </FormField>
              <div className="flex justify-end">
                <Button type="submit" disabled={!localFile || uploading} loading={uploading}>
                  <Upload />
                  上传固件
                </Button>
              </div>
            </form>
          </SettingsCard>
        ) : null}

        <SettingsCard title="自动更新" description="配置固件检测周期与漫游策略" loading={loading}>
          <form onSubmit={saveAutoSettings} className="grid gap-5">
            <FormField label="更新模式" htmlFor="fota-mode">
              <NativeSelectWrap>
                <Select
                  id="fota-mode"
                  value={form.updateMode}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, updateMode: event.target.value }))
                  }
                >
                  <option value="0">手动检查</option>
                  <option value="1">自动检测</option>
                </Select>
              </NativeSelectWrap>
            </FormField>
            <FormField label="检测间隔（天）" htmlFor="fota-interval">
              <Input
                id="fota-interval"
                type="number"
                min="1"
                value={form.intervalDay}
                disabled={form.updateMode === "0"}
                onChange={(event) =>
                  setForm((value) => ({ ...value, intervalDay: event.target.value }))
                }
              />
            </FormField>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">允许漫游更新</p>
                <p className="mt-1 text-xs text-muted-foreground">漫游网络下仍可检测与下载</p>
              </div>
              <Switch
                label="允许漫游更新"
                checked={form.allowRoaming}
                disabled={loading}
                onCheckedChange={(allowRoaming) => setForm((value) => ({ ...value, allowRoaming }))}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Download />
                保存自动更新
              </Button>
            </div>
          </form>
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}
