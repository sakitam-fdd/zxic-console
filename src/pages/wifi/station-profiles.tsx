import { Lock, PencilLine, Plus, RefreshCw, Search, Trash2, Wifi } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/page";
import {
  Badge,
  Button,
  FormField,
  Input,
  NativeSelectWrap,
  PasswordInput,
  Select,
} from "@/components/ui/primitives";
import { getValues, postApi } from "@/features/device/api";
import { useConfirm } from "@/features/feedback/confirm-provider";
import { sleep } from "@/lib/utils";

const slots = Array.from({ length: 10 }, (_, i) => (i ? `wifi_profile${i}` : "wifi_profile"));
const manualMac = "0F:00:00:00:00:00";
const blank = {
  id: "",
  provider: "0",
  status: "0",
  signal: "0",
  ssid: "",
  auth: "WPA2PSK",
  cipher: "TKIPCCMP",
  password: "",
  key: "0",
  mac: manualMac,
};
type Profile = typeof blank;

const AUTH_LABELS: Record<string, string> = {
  OPEN: "不加密（OPEN）",
  SHARED: "WEP 共享密钥（SHARED）",
  WPAPSK: "WPA-PSK",
  WPA2PSK: "WPA2-PSK",
  WPAPSKWPA2PSK: "WPA / WPA2 混合",
  WPA3Personal: "WPA3-Personal",
  WPA2WPA3: "WPA2 / WPA3 混合",
};

const CIPHER_LABELS: Record<string, string> = {
  NONE: "无加密",
  WEP: "WEP",
  CCMP: "AES (CCMP)",
  TKIP: "TKIP",
  TKIPCCMP: "自动（TKIP / AES）",
};

function encode(p: Profile) {
  return [
    p.id,
    p.provider,
    p.status,
    p.signal,
    p.ssid,
    p.auth,
    p.cipher,
    p.password || "0",
    p.key,
    p.mac,
  ].join(",");
}

async function readProfiles() {
  const data = await getValues(["wifi_profile_num", ...slots]);
  const profiles: Profile[] = [];
  for (const slot of slots) {
    for (const row of (data[slot] || "").split(";").filter(Boolean)) {
      const fields = row.split(",");
      if (fields.length !== 10) throw new Error("设备热点配置格式无法识别");
      const [id, provider, status, signal, ssid, auth, cipher, password, key, mac] = fields;
      profiles.push({
        id,
        provider,
        status,
        signal,
        ssid,
        auth,
        cipher,
        password: password === "0" ? "" : password,
        key,
        mac,
      });
    }
  }
  if (
    profiles.length > slots.length ||
    (data.wifi_profile_num &&
      /^\d+$/.test(data.wifi_profile_num) &&
      profiles.length !== Number(data.wifi_profile_num))
  ) {
    throw new Error("无法完整读取设备上的热点列表");
  }
  return profiles;
}

async function accepted(id: string, payload: Record<string, unknown> = {}) {
  const response = await postApi({ goformId: id, ...payload });
  if (response.result === "processing") throw new Error("设备正忙，请稍后重试");
  if (response.result === "exist") throw new Error("该热点配置已存在");
  if (response.result === "spot_connected" || response.result === "spot_connecting") {
    throw new Error("当前已连接或正在连接该热点，请先断开后再操作");
  }
  if (response.result !== "success") {
    throw new Error("设备没有接受此次操作");
  }
}

async function ensureStationReady() {
  const state = await getValues(["wifi_cur_state", "WscModeOption"], true);
  if (state.wifi_cur_state === "0") {
    throw new Error("当前 Wi-Fi 已关闭，请先开启 Wi-Fi 热点");
  }
  if (state.WscModeOption === "1") {
    throw new Error("WPS 正在配网中，请稍后再试");
  }
}

export function StationProfiles({ onConnected }: { onConnected: () => Promise<void> }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [draft, setDraft] = useState<Profile>();
  const [found, setFound] = useState<Profile[]>([]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" }>({
    text: "",
    tone: "info",
  });
  const mounted = useRef(false);
  const confirm = useConfirm();

  useEffect(() => {
    mounted.current = true;
    let active = true;
    readProfiles()
      .then((items) => {
        if (active) {
          setProfiles(items);
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) {
          setMessage({ text: e instanceof Error ? e.message : "读取失败", tone: "error" });
        }
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage({ text: "", tone: "info" });
    try {
      await task();
    } catch (e) {
      if (mounted.current) {
        setMessage({
          text: e instanceof Error ? e.message : "操作失败",
          tone: "error",
        });
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function refresh() {
    const items = await readProfiles();
    setProfiles(items);
    setReady(true);
    return items;
  }

  async function refreshList() {
    await refresh();
    setFound([]);
    setDraft(undefined);
  }

  async function scan() {
    await ensureStationReady();
    setFound([]);
    await accepted("WLAN_SET_STA_REFRESH");
    for (let i = 0; i < 60 && mounted.current; i++) {
      await sleep(1000);
      if (!mounted.current) return;
      const data = await getValues(["scan_finish", "EX_APLIST", "EX_APLIST1"]);
      if (data.scan_finish === "0") continue;
      if (data.scan_finish === "2") throw new Error("设备正在处理其他无线任务，请稍后重试");
      if (data.scan_finish !== "1") throw new Error("设备未完成扫描，请稍后重试");
      const hits = [data.EX_APLIST, data.EX_APLIST1]
        .flatMap((x) => (x || "").split(";"))
        .filter(Boolean)
        .flatMap((row) => {
          const parts = row.split(",");
          if (parts.length !== 8) return [];
          const [, , ssid, signal, , auth, cipher, mac] = parts;
          return [{ ...blank, ssid, signal, auth, cipher, mac }];
        });
      setFound(hits);
      setMessage({
        text: hits.length
          ? `找到 ${hits.length} 个附近热点，点击即可填入表单`
          : "没有发现热点，可手动添加",
        tone: "info",
      });
      return;
    }
    if (mounted.current) throw new Error("扫描超时，请重试");
  }

  async function persist(p: Profile, remove = false) {
    await ensureStationReady();
    const latest = await readProfiles();
    const original = profiles.find((item) => item.id === p.id);
    const previous = latest.find((item) => item.id === p.id);
    if (
      p.id &&
      (!previous ||
        !original ||
        previous.provider === "1" ||
        previous.status === "1" ||
        encode({ ...previous, status: "", signal: "" }) !==
          encode({ ...original, status: "", signal: "" }))
    ) {
      throw new Error("热点状态已变化或当前正在连接，请刷新后再试");
    }
    if (!p.id && latest.length >= 10) throw new Error("最多可保存 10 个热点");
    if (
      !remove &&
      (!p.ssid.trim() ||
        new TextEncoder().encode(p.ssid).length > 32 ||
        /[,;\r\n"\\]/.test(p.ssid + p.password))
    ) {
      throw new Error("SSID 限 1–32 字节，名称和密码不能包含逗号、分号、引号、反斜杠或换行");
    }
    if (!remove && p.cipher !== "NONE") {
      if (p.cipher === "WEP") {
        if (
          !/^([\x20-\x7e]{5}|[\x20-\x7e]{13}|[a-fA-F0-9]{10}|[a-fA-F0-9]{26})$/.test(p.password)
        ) {
          throw new Error("WEP 密钥需为 5/13 位 ASCII 字符或 10/26 位十六进制");
        }
      } else if (!/^(?:[\x20-\x7e]{8,63}|[a-fA-F0-9]{64})$/.test(p.password)) {
        throw new Error("无线密码需为 8–63 位 ASCII 字符或 64 位十六进制密钥");
      }
    }

    const value = {
      ...p,
      id: p.id || String(Date.now()),
      status: previous?.status || "0",
      signal: previous?.signal || p.signal,
    };
    const next = previous
      ? remove
        ? latest.filter((item) => item.id !== p.id)
        : latest.map((item) => (item.id === p.id ? value : item))
      : [...latest, value];
    const payload = Object.fromEntries(
      slots.map((key, i) => [key, next[i] ? encode(next[i]) : ""]),
    );
    await accepted("WIFI_SPOT_PROFILE_UPDATE", {
      ...payload,
      action: remove ? "delete" : previous ? "modify" : "add",
      wifi_profile_num: next.length,
      wifi_update_profile: encode(remove && previous ? previous : value),
    });
    setDraft(undefined);
    await refresh();
    toast.success(remove ? "热点已移除" : "热点已保存");
  }

  async function connect(p: Profile) {
    await ensureStationReady();
    if (
      !(await confirm({
        title: `连接 ${p.ssid}？`,
        description: "切换上行网络可能中断当前蜂窝连接。",
        confirmLabel: "连接",
      }))
    ) {
      return;
    }
    await accepted("WLAN_SET_STA_CON", {
      EX_SSID1: p.ssid,
      EX_AuthMode: p.auth,
      EX_EncrypType: p.cipher,
      EX_DefaultKeyID: p.key,
      EX_WEPKEY: p.password,
      EX_WPAPSK1: p.password,
      EX_wifi_profile: p.id,
      EX_mac: p.mac,
    });
    setMessage({ text: "正在等待设备连接…", tone: "info" });
    for (let i = 0; i < 30 && mounted.current; i++) {
      await sleep(2000);
      if (!mounted.current) return;
      const items = await readProfiles();
      setProfiles(items);
      if (items.some((item) => item.id === p.id && item.status === "1")) {
        setMessage({ text: `已连接 ${p.ssid}`, tone: "info" });
        toast.success(`已连接 ${p.ssid}`);
        await onConnected();
        return;
      }
    }
    if (mounted.current) {
      await onConnected();
      setMessage({ text: "连接请求已提交，尚未确认连通，请刷新状态。", tone: "info" });
    }
  }

  const patch = (values: Partial<Profile>) =>
    setDraft((current) => current && { ...current, ...values });

  const isWpaFamily = (auth: string) =>
    ["WPAPSK", "WPA2PSK", "WPAPSKWPA2PSK", "WPA3Personal", "WPA2WPA3"].includes(auth);

  return (
    <SettingsCard title="上级热点" description="扫描或手动保存上级 Wi-Fi 凭据" loading={busy}>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void run(refreshList)}>
            <RefreshCw />
            刷新列表
          </Button>
          <Button disabled={!ready} onClick={() => void run(scan)}>
            <Search />
            扫描热点
          </Button>
          <Button variant="outline" disabled={!ready} onClick={() => setDraft({ ...blank })}>
            <Plus />
            手动添加
          </Button>
        </div>

        {found.length > 0 ? (
          <div className="rounded-xl border border-border bg-muted/25 p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">附近可用热点</p>
            <div className="flex flex-wrap gap-2">
              {found.map((p) => (
                <Button
                  key={`${p.mac}-${p.ssid}`}
                  variant="outline"
                  size="sm"
                  onClick={() => setDraft(p)}
                >
                  <Wifi className="size-3.5" />
                  <span className="max-w-[160px] truncate">{p.ssid || "隐藏热点"}</span>
                  {p.cipher !== "NONE" ? <Lock className="size-3 text-muted-foreground" /> : null}
                  <span className="text-xs text-muted-foreground">{p.signal}/5</span>
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {ready && profiles.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            尚未保存热点。扫描附近网络，或手动添加隐藏的热点。
          </p>
        ) : null}

        {profiles.length > 0 ? (
          <div className="space-y-2.5">
            {profiles.map((p) => (
              <div
                key={p.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-background/55 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{p.ssid}</span>
                    {p.status === "1" ? (
                      <Badge variant="success">已连接</Badge>
                    ) : (
                      <Badge variant="outline">{AUTH_LABELS[p.auth] || p.auth}</Badge>
                    )}
                    {p.provider === "1" ? <Badge variant="secondary">预设</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    信号 {p.signal}/5 · 加密 {CIPHER_LABELS[p.cipher] || p.cipher}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={p.status === "1"}
                    onClick={() => void run(() => connect(p))}
                  >
                    连接
                  </Button>
                  {p.provider !== "1" ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={p.status === "1"}
                        onClick={() => setDraft({ ...p })}
                      >
                        <PencilLine />
                        编辑
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        disabled={p.status === "1"}
                        onClick={() =>
                          void run(async () => {
                            if (
                              await confirm({
                                title: "删除已保存热点？",
                                description: `将移除 ${p.ssid} 的连接配置。`,
                                confirmLabel: "删除",
                                destructive: true,
                              })
                            ) {
                              await persist(p, true);
                            }
                          })
                        }
                      >
                        <Trash2 />
                        删除
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {draft ? (
          <form
            className="grid max-w-xl gap-4 rounded-xl border border-border bg-muted/20 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => persist(draft));
            }}
          >
            <p className="text-sm font-medium">{draft.id ? "编辑上级热点" : "添加上级热点"}</p>
            <FormField label="上级热点名称（SSID）" htmlFor="station-profiles-ssid">
              <Input
                id="station-profiles-ssid"
                required
                maxLength={32}
                value={draft.ssid}
                onChange={(e) => patch({ ssid: e.target.value, mac: manualMac })}
              />
            </FormField>
            <FormField label="安全模式" htmlFor="station-profiles-auth">
              <NativeSelectWrap>
                <Select
                  id="station-profiles-auth"
                  value={draft.auth}
                  onChange={(e) =>
                    patch({
                      auth: e.target.value,
                      cipher:
                        e.target.value === "OPEN"
                          ? "NONE"
                          : e.target.value === "SHARED"
                            ? "WEP"
                            : isWpaFamily(e.target.value)
                              ? "TKIPCCMP"
                              : "NONE",
                      password: "",
                    })
                  }
                >
                  {[
                    ...new Set([
                      "OPEN",
                      "SHARED",
                      "WPAPSK",
                      "WPA2PSK",
                      "WPAPSKWPA2PSK",
                      "WPA3Personal",
                      "WPA2WPA3",
                      draft.auth,
                    ]),
                  ].map((x) => (
                    <option key={x} value={x}>
                      {AUTH_LABELS[x] || x}
                    </option>
                  ))}
                </Select>
              </NativeSelectWrap>
            </FormField>
            <FormField label="加密方式" htmlFor="station-profiles-cipher">
              <NativeSelectWrap>
                <Select
                  id="station-profiles-cipher"
                  value={draft.cipher}
                  onChange={(e) => patch({ cipher: e.target.value })}
                >
                  {[
                    ...new Set([
                      ...(draft.auth === "OPEN"
                        ? ["NONE", "WEP"]
                        : draft.auth === "SHARED"
                          ? ["WEP"]
                          : ["CCMP", "TKIP", "TKIPCCMP"]),
                      draft.cipher,
                    ]),
                  ].map((x) => (
                    <option key={x} value={x}>
                      {CIPHER_LABELS[x] || x}
                    </option>
                  ))}
                </Select>
              </NativeSelectWrap>
            </FormField>
            {draft.cipher === "WEP" ? (
              <FormField label="WEP 密钥序号" htmlFor="station-profiles-key-index">
                <NativeSelectWrap>
                  <Select
                    id="station-profiles-key-index"
                    value={draft.key}
                    onChange={(e) => patch({ key: e.target.value })}
                  >
                    {[0, 1, 2, 3].map((k) => (
                      <option value={k} key={k}>
                        密钥 {k + 1}
                      </option>
                    ))}
                  </Select>
                </NativeSelectWrap>
              </FormField>
            ) : null}
            {draft.cipher !== "NONE" ? (
              <FormField label="热点密码" htmlFor="station-profiles-password">
                <PasswordInput
                  id="station-profiles-password"
                  required
                  value={draft.password}
                  onChange={(e) => patch({ password: e.target.value })}
                />
              </FormField>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">保存热点</Button>
              <Button type="button" variant="outline" onClick={() => setDraft(undefined)}>
                取消
              </Button>
            </div>
          </form>
        ) : null}

        {message.text ? (
          <p
            role="status"
            className={
              message.tone === "error"
                ? "rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
                : "rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm text-muted-foreground"
            }
          >
            {message.text}
          </p>
        ) : null}
      </fieldset>
    </SettingsCard>
  );
}
