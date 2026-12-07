import { useState } from "react";
import { SettingsCard } from "@/components/page";
import { Button, FormField, Input } from "@/components/ui/primitives";
import { postApi } from "@/features/device/api";
import { useDeviceStore } from "@/features/device/store";
import { useConfirm } from "@/features/feedback/confirm-provider";
import { formatResideBand, formatSignalDbm } from "@/lib/utils";

async function modem(command: string) {
  const { result } = await postApi({ goformId: "EXECUTE_AT_COMMAND", at_cmd: command });
  if (!/^\s*OK\s*$/m.test((result || "").replace(/\r/g, ""))) {
    throw new Error(`设备未确认 ${command}。`);
  }
  return result || "";
}

async function readLock() {
  const result = await modem("AT+ZLTELC?");
  const exact = result.match(/^\+?ZLTELC:\s*([01]),\s*(\d+),\s*(\d+)/im);
  if (exact) {
    return { enabled: exact[1] === "1", frequency: exact[2], pci: exact[3] };
  }
  const numbers = result.match(/\d+/g);
  if (numbers && numbers.length >= 3 && (numbers[0] === "0" || numbers[0] === "1")) {
    return { enabled: numbers[0] === "1", frequency: numbers[1], pci: numbers[2] };
  }
  throw new Error("设备没有返回可识别的小区锁定状态。");
}

export function CellLockCard() {
  const confirm = useConfirm();
  const snapshot = useDeviceStore((s) => s.snapshot);
  const signal = snapshot.signal;
  const info = snapshot.info;
  const [state, setState] = useState<Awaited<ReturnType<typeof readLock>>>();
  const [frequency, setFrequency] = useState("");
  const [pci, setPci] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" }>({
    text: "",
    tone: "info",
  });
  const [needsRadio, setNeedsRadio] = useState(false);

  const livePci = signal.detail_cell_pci || info.detail_cell_pci || "—";
  const liveCellId = signal.detail_cell_id || info.detail_cell_id || "—";
  const liveRsrp = formatSignalDbm(signal.lte_rsrp || info.lte_rsrp);
  const liveSinr = signal.detail_cell_sinr || info.detail_cell_sinr || "—";
  const liveBand = formatResideBand(signal.reside_band);

  async function refresh() {
    const value = await readLock();
    setState(value);
    setFrequency(value.enabled ? value.frequency : "");
    setPci(value.enabled ? value.pci : "");
    return value;
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice({ text: "", tone: "info" });
    try {
      await action();
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : "无法确认设备状态，请重新读取。",
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function apply(enabled: boolean) {
    if (
      enabled &&
      ![frequency, pci].every((x) => /^\d+$/.test(x) && Number(x) >= 1 && Number(x) <= 65535)
    ) {
      throw new Error("请按原厂范围输入 1 至 65535 的整数。");
    }
    if (
      !(await confirm({
        title: enabled ? "锁定指定小区？" : "解除小区锁定？",
        description: "设备会重新启动蜂窝无线模块，移动网络将短暂断开。",
        confirmLabel: "确认应用",
      }))
    ) {
      return;
    }
    const before = await readLock();
    if (
      !state ||
      before.enabled !== state.enabled ||
      before.frequency !== state.frequency ||
      before.pci !== state.pci
    ) {
      throw new Error("设备状态已变化，请重新读取。");
    }
    const target = enabled ? `1,${Number(frequency)},${Number(pci)}` : "0,65535,65535";
    setState(undefined);
    await modem(`AT+ZLTELC=${target}`);
    setNeedsRadio(true);
    try {
      await modem("AT+CFUN=0");
    } finally {
      await modem("AT+CFUN=1");
      setNeedsRadio(false);
    }
    const after = await refresh();
    if (
      after.enabled !== enabled ||
      (enabled &&
        (Number(after.frequency) !== Number(frequency) || Number(after.pci) !== Number(pci)))
    ) {
      throw new Error("设备回读与目标设置不同，请查看当前状态。");
    }
    setNotice({ text: "已应用并回读确认。", tone: "info" });
  }

  return (
    <SettingsCard
      title="蜂窝小区锁定"
      loading={busy}
      description="读取调制解调器状态后，可按频点（EARFCN）和小区 ID（PCI）设置锁定。"
    >
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs sm:grid-cols-5">
          <div className="min-w-0">
            <p className="text-muted-foreground">当前频段</p>
            <p className="mt-1 font-mono font-semibold">{liveBand}</p>
          </div>
          <div className="min-w-0">
            <p className="text-muted-foreground">当前 PCI</p>
            <p className="mt-1 font-mono font-semibold">{livePci}</p>
          </div>
          <div className="min-w-0">
            <p className="text-muted-foreground">Cell ID</p>
            <p className="mt-1 truncate font-mono font-semibold">{liveCellId}</p>
          </div>
          <div className="min-w-0">
            <p className="text-muted-foreground">RSRP</p>
            <p className="mt-1 font-mono font-semibold">{liveRsrp}</p>
          </div>
          <div className="min-w-0">
            <p className="text-muted-foreground">SINR</p>
            <p className="mt-1 font-mono font-semibold">{liveSinr}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              void run(async () => {
                setState(undefined);
                await refresh();
              })
            }
          >
            读取锁定状态
          </Button>
          {needsRadio ? (
            <Button
              onClick={() =>
                void run(async () => {
                  await modem("AT+CFUN=1");
                  setNeedsRadio(false);
                  await refresh();
                })
              }
            >
              恢复蜂窝无线模块
            </Button>
          ) : null}
        </div>

        {state ? (
          <div className="grid max-w-md gap-4">
            <p className="text-sm font-medium">
              当前状态 ·{" "}
              {state.enabled ? `已锁定（频点 ${state.frequency}，小区 ID ${state.pci}）` : "未锁定"}
            </p>
            <FormField label="频点（EARFCN）" htmlFor="cell-frequency">
              <Input
                id="cell-frequency"
                inputMode="numeric"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
              />
            </FormField>
            <FormField label="小区 ID（PCI）" htmlFor="cell-pci">
              <Input
                id="cell-pci"
                inputMode="numeric"
                value={pci}
                onChange={(e) => setPci(e.target.value)}
              />
            </FormField>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={needsRadio || !frequency || !pci}
                onClick={() => void run(() => apply(true))}
              >
                应用锁定
              </Button>
              <Button
                variant="outline"
                disabled={needsRadio || !state.enabled}
                onClick={() => void run(() => apply(false))}
              >
                解除锁定
              </Button>
            </div>
          </div>
        ) : null}

        {notice.text ? (
          <p
            role="status"
            className={
              notice.tone === "error"
                ? "rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
                : "rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-700 dark:text-emerald-300"
            }
          >
            {notice.text}
          </p>
        ) : null}
      </fieldset>
    </SettingsCard>
  );
}
