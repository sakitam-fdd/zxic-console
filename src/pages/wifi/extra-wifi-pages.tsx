import { Link2, RadioTower, Save, Shield, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { HelpCard, PageHeader, SettingsCard, SettingsLayout } from "@/components/page";
import {
  Badge,
  Button,
  FormField,
  Input,
  NativeSelectWrap,
  PasswordInput,
  Select,
  Switch,
  Textarea,
} from "@/components/ui/primitives";
import { submitDevice } from "@/features/device/actions";
import { getValues, postApi } from "@/features/device/api";
import { useDeviceStore } from "@/features/device/store";
import { useConfirm } from "@/features/feedback/confirm-provider";
import { safeBtoa, unmaskPassword } from "@/lib/utils";
import { defaultWifiClientLimit, wifiClientLimit } from "./client-limit";
import { StationProfiles } from "./station-profiles";

/** WPS 快速连接 · 原厂 #wlan_wps */
export function WifiWpsPage() {
  const info = useDeviceStore((state) => state.snapshot.info);
  const network = useDeviceStore((state) => state.snapshot.network);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    ssid: "",
    mode: "PBC",
    pin: "",
    index: "1",
  });

  const mainSsid = network.SSID1 || info.SSID1 || "";
  const guestSsid = info.m_SSID || "";
  const wifiOff = network.wifi_cur_state === "0";
  const hiddenSsid = (form.index === "2" ? info.m_HideSSID : info.HideSSID) === "1";

  useEffect(() => {
    setForm((current) => ({
      ...current,
      ssid: current.index === "2" ? guestSsid || mainSsid : mainSsid || guestSsid || current.ssid,
    }));
  }, [guestSsid, mainSsid]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (wifiOff) {
      toast.error("Wi-Fi 已关闭，请先开启 Wi-Fi 热点");
      return;
    }
    if (hiddenSsid) {
      toast.error("隐藏 SSID 时无法使用 WPS，请先开启 SSID 广播");
      return;
    }
    if (!form.ssid.trim()) {
      toast.error("请填写 WPS 对应的 SSID");
      return;
    }
    if (form.mode === "PIN" && !/^\d{4,8}$/.test(form.pin)) {
      toast.error("请输入 4–8 位 WPS PIN");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "WIFI_WPS_SET",
          WPS_SSID: form.ssid,
          wps_mode: form.mode,
          wifi_wps_index: form.index,
          ...(form.mode === "PIN" ? { wps_pin: form.pin } : {}),
        }),
        form.mode === "PBC" ? "已启动 WPS 按钮模式" : "已提交 WPS PIN",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "WPS 设置失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Wi-Fi WPS"
        title="WPS 设置"
        description="通过按键（PBC）或 PIN 码让客户端快速加入热点。"
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>PBC 模式：在设备端启动后，于两分钟内在客户端按下 WPS。</p>
            <p>PIN 模式：输入客户端显示的 WPS PIN，兼容性因终端而异。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="WPS 参数" description="快速无线配网设置" loading={loading}>
          {wifiOff ? (
            <p className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/8 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              当前 Wi-Fi 已关闭，请先开启热点后再使用 WPS。
            </p>
          ) : hiddenSsid ? (
            <p className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/8 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              当前所选 SSID 已关闭广播，WPS 功能不可用。
            </p>
          ) : null}
          <form onSubmit={submit} className="grid gap-5">
            <FormField label="SSID" htmlFor="wps-ssid">
              <Input
                id="wps-ssid"
                value={form.ssid}
                disabled={wifiOff}
                onChange={(event) => setForm((value) => ({ ...value, ssid: event.target.value }))}
              />
            </FormField>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField label="WPS 模式" htmlFor="wps-mode">
                <NativeSelectWrap>
                  <Select
                    id="wps-mode"
                    value={form.mode}
                    disabled={wifiOff}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, mode: event.target.value }))
                    }
                  >
                    <option value="PBC">PBC · 按键模式</option>
                    <option value="PIN">PIN · 密码模式</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
              <FormField label="SSID 索引" htmlFor="wps-index">
                <NativeSelectWrap>
                  <Select
                    id="wps-index"
                    value={form.index}
                    disabled={wifiOff}
                    onChange={(event) => {
                      const nextIndex = event.target.value;
                      setForm((value) => ({
                        ...value,
                        index: nextIndex,
                        ssid: nextIndex === "2" ? guestSsid || value.ssid : mainSsid || value.ssid,
                      }));
                    }}
                  >
                    <option value="1">主 SSID</option>
                    <option value="2">访客 SSID</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
            </div>
            {form.mode === "PIN" ? (
              <FormField label="WPS PIN" htmlFor="wps-pin">
                <Input
                  id="wps-pin"
                  inputMode="numeric"
                  disabled={wifiOff}
                  value={form.pin}
                  onChange={(event) => setForm((value) => ({ ...value, pin: event.target.value }))}
                />
              </FormField>
            ) : null}
            <div className="flex justify-end">
              <Button type="submit" loading={loading} disabled={wifiOff || hiddenSsid}>
                <RadioTower />
                启动 WPS
              </Button>
            </div>
          </form>
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** 访客 / 副 SSID · 原厂 #wlan_guset */
export function WifiGuestPage() {
  const [maxWifiClients, setMaxWifiClients] = useState(defaultWifiClientLimit);
  const [canWrite, setCanWrite] = useState(false);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [form, setForm] = useState({
    ssid: "",
    hide: "0",
    maxClients: "5",
    authMode: "WPA2PSK",
    cipher: "1",
    noForwarding: false,
    showQr: false,
    password: "",
  });
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getValues(
        [
          "m_ssid_enable",
          "hw_version",
          "MAX_Station_num",
          "m_SSID",
          "m_HideSSID",
          "m_MAX_Access_num",
          "m_AuthMode",
          "m_WPAPSK1_encode",
          "m_WPAPSK1",
          "m_NoForwarding",
          "m_show_qrcode_flag",
          "m_EncrypType",
          "cipher",
        ],
        true,
      );
      const rawCipher = data.m_EncrypType || data.cipher || "1";
      const normalizedCipher =
        rawCipher === "TKIP"
          ? "0"
          : rawCipher === "AES" || rawCipher === "CCMP"
            ? "1"
            : rawCipher === "TKIPAES" || rawCipher === "TKIPCCMP"
              ? "2"
              : rawCipher;
      const supported =
        data.m_ssid_enable === "1" ||
        (Boolean(data.hw_version) &&
          data.hw_version !== "F231ZC_V1.0_OM_OM" &&
          data.m_ssid_enable === "0");
      setCanWrite(supported);
      setMaxWifiClients(wifiClientLimit(data.MAX_Station_num));
      setEnabled(data.m_ssid_enable === "1");
      setForm({
        ssid: data.m_SSID || "",
        hide: data.m_HideSSID || "0",
        maxClients: data.m_MAX_Access_num || "5",
        authMode: data.m_AuthMode || "WPA2PSK",
        cipher: normalizedCipher,
        noForwarding: data.m_NoForwarding === "1",
        showQr: data.m_show_qrcode_flag === "1",
        password: unmaskPassword(data.m_WPAPSK1_encode || data.m_WPAPSK1),
      });
    } catch (error) {
      setCanWrite(false);
      setMaxWifiClients(defaultWifiClientLimit);
      toast.error(error instanceof Error ? error.message : "访客网络读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleMultiSsid(next: boolean) {
    if (!canWrite || loading) return;
    if (
      !(await confirm({
        title: next ? "启用访客热点？" : "关闭访客热点？",
        description: "切换副 SSID 会重启无线热点，已连接设备将短暂重连。",
        confirmLabel: "确认切换",
      }))
    ) {
      return;
    }
    setEnabled(next);
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "SET_WIFI_INFO",
          wifiEnabled: "1",
          m_ssid_enable: next ? "1" : "0",
        }),
        next ? "访客网络已启用" : "访客网络已关闭",
      );
      await load();
    } catch (error) {
      setEnabled(!next);
      toast.error(error instanceof Error ? error.message : "切换失败");
    } finally {
      setLoading(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canWrite || loading) return;
    const maxClients = Number(form.maxClients);
    if (!Number.isSafeInteger(maxClients) || maxClients < 1 || maxClients > maxWifiClients) {
      toast.error(`最大接入数需为 1–${maxWifiClients} 的整数`);
      return;
    }
    if (!form.ssid.trim() || new TextEncoder().encode(form.ssid).length > 32) {
      toast.error("访客 SSID 限 1–32 字节");
      return;
    }
    if (
      form.authMode !== "OPEN" &&
      !/^(?:[\x20-\x7e]{8,63}|[a-fA-F0-9]{64})$/.test(form.password)
    ) {
      toast.error("访客密码需为 8–63 位 ASCII 字符或 64 位十六进制密钥");
      return;
    }
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        goformId: "SET_WIFI_SSID2_SETTINGS",
        m_SSID: form.ssid,
        m_HideSSID: form.hide,
        m_MAX_Access_num: form.maxClients,
        m_AuthMode: form.authMode,
        m_NoForwarding: form.noForwarding ? "1" : "0",
        m_show_qrcode_flag: form.showQr ? "1" : "0",
      };
      if (form.authMode === "OPEN") {
        payload.cipher = "NONE";
        payload.m_EncrypType = "NONE";
      } else {
        payload.cipher = form.cipher;
        payload.m_EncrypType = form.cipher;
        payload.m_WPAPSK1 = safeBtoa(form.password);
      }
      await submitDevice(postApi(payload), "访客网络设置已保存");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Guest SSID"
        title="访客网络"
        description="配置副 SSID、安全模式、最大接入数与客户端隔离。"
        actions={
          <div className="flex items-center gap-3 rounded-full border border-border bg-card px-3 py-1.5">
            <span className="text-xs font-medium">访客 SSID</span>
            <Switch
              label="启用访客网络"
              checked={enabled}
              disabled={loading || !canWrite}
              onCheckedChange={toggleMultiSsid}
            />
          </div>
        }
      />
      {!loading && !canWrite && (
        <p role="status" className="text-sm text-muted-foreground">
          当前固件未确认支持副 SSID 设置，已保留查询入口。
        </p>
      )}
      <SettingsLayout
        aside={
          <HelpCard>
            <p>访客网络与主热点共用射频，建议限制最大接入数。</p>
            <p>开启客户端隔离后，访客设备之间通常无法互相访问。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="访客热点" description="配置副 SSID 无线参数" loading={loading}>
          <form onSubmit={submit} className="grid gap-5">
            <FormField label="网络名称（SSID）" htmlFor="guest-ssid">
              <Input
                id="guest-ssid"
                maxLength={32}
                value={form.ssid}
                disabled={!canWrite || !enabled}
                onChange={(event) => setForm((value) => ({ ...value, ssid: event.target.value }))}
              />
            </FormField>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField label="SSID 广播" htmlFor="guest-hide">
                <NativeSelectWrap>
                  <Select
                    id="guest-hide"
                    value={form.hide}
                    disabled={!canWrite || !enabled}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, hide: event.target.value }))
                    }
                  >
                    <option value="0">广播</option>
                    <option value="1">隐藏</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
              <FormField label="最大接入数" htmlFor="guest-max">
                <Input
                  id="guest-max"
                  type="number"
                  min="1"
                  max={maxWifiClients}
                  value={form.maxClients}
                  disabled={!canWrite || !enabled}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, maxClients: event.target.value }))
                  }
                />
              </FormField>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField label="安全模式" htmlFor="guest-auth">
                <NativeSelectWrap>
                  <Select
                    id="guest-auth"
                    value={form.authMode}
                    disabled={!canWrite || !enabled}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, authMode: event.target.value }))
                    }
                  >
                    <option value="OPEN">开放网络</option>
                    <option value="WPA2PSK">WPA2-PSK</option>
                    <option value="WPAPSKWPA2PSK">WPA/WPA2 混合</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
              <FormField label="加密算法" htmlFor="guest-cipher">
                <NativeSelectWrap>
                  <Select
                    id="guest-cipher"
                    value={form.cipher}
                    disabled={!canWrite || !enabled || form.authMode === "OPEN"}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, cipher: event.target.value }))
                    }
                  >
                    <option value="1">AES</option>
                    <option value="0">TKIP</option>
                    <option value="2">TKIP+AES</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
            </div>
            <FormField
              label="密码"
              htmlFor="guest-pass"
              description="8–63 位 ASCII 字符，或 64 位十六进制密钥"
            >
              <PasswordInput
                id="guest-pass"
                value={form.password}
                disabled={!canWrite || !enabled || form.authMode === "OPEN"}
                onChange={(event) =>
                  setForm((value) => ({ ...value, password: event.target.value }))
                }
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/55 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">客户端隔离</p>
                  <p className="text-xs text-muted-foreground">隔离访客设备之间互访</p>
                </div>
                <Switch
                  label="客户端隔离"
                  checked={form.noForwarding}
                  disabled={!canWrite || !enabled}
                  onCheckedChange={(checked) =>
                    setForm((value) => ({ ...value, noForwarding: checked }))
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/55 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">显示二维码</p>
                  <p className="text-xs text-muted-foreground">展示访客热点配网二维码</p>
                </div>
                <Switch
                  label="显示二维码"
                  checked={form.showQr}
                  disabled={!canWrite || !enabled}
                  onCheckedChange={(checked) => setForm((value) => ({ ...value, showQr: checked }))}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={loading} disabled={!canWrite || !enabled}>
                <Users />
                保存访客设置
              </Button>
            </div>
          </form>
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

function formatMacList(raw?: string) {
  return (raw || "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean)
    .join("\n");
}

/** MAC 黑白名单 · 原厂 #filter_mac */
export function WifiMacFilterPage() {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState("0");
  const [whiteText, setWhiteText] = useState("");
  const [blackText, setBlackText] = useState("");
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getValues(
        ["ACL_mode", "wifi_mac_black_list", "wifi_mac_white_list"],
        true,
      );
      setMode(data.ACL_mode || "0");
      setWhiteText(formatMacList(data.wifi_mac_white_list));
      setBlackText(formatMacList(data.wifi_mac_black_list));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "MAC 过滤读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeText = mode === "1" ? whiteText : mode === "2" ? blackText : "";

  function setActiveText(value: string) {
    if (mode === "1") setWhiteText(value);
    if (mode === "2") setBlackText(value);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parseAndValidate = (text: string) => {
      const items = [
        ...new Set(
          text
            .split(/[\n;]+/)
            .map((item) => item.trim().toUpperCase())
            .filter(Boolean),
        ),
      ];
      if (items.length > 10) {
        throw new Error("最多支持配置 10 个 MAC 地址");
      }
      for (const mac of items) {
        if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) {
          throw new Error(`MAC 地址格式无效：${mac}`);
        }
      }
      return items.join(";");
    };

    let joined = "";
    try {
      if (mode !== "0") {
        joined = parseAndValidate(activeText);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "MAC 列表校验失败");
      return;
    }

    if (
      !(await confirm({
        title: "保存 MAC 过滤设置？",
        description:
          mode === "1"
            ? "启用白名单后，不在名单内的无线设备（包括当前设备）将被断开。"
            : "保存后设备将按新规则过滤无线连接。",
        confirmLabel: "确认保存",
      }))
    ) {
      return;
    }

    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        goformId: "WIFI_MAC_FILTER",
        ACL_mode: mode,
      };
      if (mode === "1") payload.wifi_mac_white_list = joined;
      if (mode === "2") payload.wifi_mac_black_list = joined;
      await submitDevice(postApi(payload), "MAC 过滤已保存");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="MAC filter"
        title="MAC 过滤"
        description="禁用、白名单或黑名单方式限制可连接热点的设备。"
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>模式 0 关闭过滤；1 仅允许白名单；2 拒绝黑名单。</p>
            <p>白名单与黑名单独立保存，每行一个 MAC（最多 10 个），格式如 AA:BB:CC:DD:EE:FF。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="过滤规则" description="无线终端访问控制" loading={loading}>
          <form onSubmit={submit} className="grid gap-5">
            <FormField label="过滤模式" htmlFor="acl-mode">
              <NativeSelectWrap>
                <Select
                  id="acl-mode"
                  value={mode}
                  onChange={(event) => setMode(event.target.value)}
                >
                  <option value="0">关闭</option>
                  <option value="1">白名单（仅允许列表内设备）</option>
                  <option value="2">黑名单（拒绝列表内设备）</option>
                </Select>
              </NativeSelectWrap>
            </FormField>
            <FormField
              label={mode === "1" ? "白名单 MAC" : mode === "2" ? "黑名单 MAC" : "MAC 列表"}
              htmlFor="mac-list"
              description="每行一个地址，最多 10 个"
            >
              <Textarea
                id="mac-list"
                className="min-h-40 font-mono text-base sm:text-sm"
                disabled={mode === "0"}
                value={activeText}
                onChange={(event) => setActiveText(event.target.value)}
                placeholder={"AA:BB:CC:DD:EE:FF\n11:22:33:44:55:66"}
              />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Shield />
                保存 MAC 过滤
              </Button>
            </div>
          </form>
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** Internet Wi-Fi / AP Station · 原厂 #wlan_station */
export function WifiApStationPage() {
  const [profileRevision, setProfileRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState({
    ssid: "",
    ipStatus: "",
    profile: "",
    priority: "",
  });
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getValues(
        [
          "wifi_sta_connection",
          "EX_SSID1",
          "sta_ip_status",
          "EX_wifi_profile",
          "pswan_priority",
          "wifiwan_priority",
          "ethwan_priority",
        ],
        true,
      );
      const hasPriority = data.wifiwan_priority !== "" && data.pswan_priority !== "";
      const priority = hasPriority
        ? Number(data.wifiwan_priority) > Number(data.pswan_priority)
          ? "Wi-Fi 优先"
          : "蜂窝优先"
        : "";
      setEnabled(data.wifi_sta_connection === "1");
      setStatus({
        ssid: data.EX_SSID1 || "",
        ipStatus: data.sta_ip_status || "",
        profile: data.EX_wifi_profile || "",
        priority,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "AP Station 读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(next: boolean) {
    setEnabled(next);
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "WIFI_STA_CONTROL",
          wifi_sta_connection: next ? "1" : "0",
        }),
        next ? "已启用 Wi-Fi 上行" : "已关闭 Wi-Fi 上行",
      );
      await load();
    } catch (error) {
      setEnabled(!next);
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setLoading(false);
    }
  }

  async function disconnect() {
    if (
      !(await confirm({
        title: "断开上级 Wi-Fi？",
        description: "设备将断开当前无线中继连接并回切至蜂窝网络。",
        confirmLabel: "断开连接",
      }))
    ) {
      return;
    }
    setLoading(true);
    try {
      await submitDevice(postApi({ goformId: "WLAN_SET_STA_DISCON" }), "已请求断开上行 Wi-Fi");
      setProfileRevision((value) => value + 1);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "断开失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="AP Station"
        title="Wi-Fi 上行"
        description="将设备作为客户端接入上级 Wi-Fi，用于中继或备用上网。"
        actions={
          <div className="flex items-center gap-3 rounded-full border border-border bg-card px-3 py-1.5">
            <span className="text-xs font-medium">STA 模式</span>
            <Switch
              label="启用 Wi-Fi 上行"
              checked={enabled}
              disabled={loading}
              onCheckedChange={toggle}
            />
          </div>
        }
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>启用后扫描上级热点，保存密码，再从列表发起连接。</p>
            <p>与热点同时开启时，部分机型会限制射频能力或重启无线。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="连接状态" description="查看当前无线上行接入与优先级" loading={loading}>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="min-w-0 rounded-xl border border-border bg-background/55 p-4">
              <p className="text-xs text-muted-foreground">上级 SSID</p>
              <p className="mt-1 truncate font-medium" title={status.ssid || "—"}>
                {status.ssid || "—"}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-border bg-background/55 p-4">
              <p className="text-xs text-muted-foreground">IP 状态</p>
              <p className="mt-1 break-all font-medium">{status.ipStatus || "—"}</p>
            </div>
            <div className="min-w-0 rounded-xl border border-border bg-background/55 p-4">
              <p className="text-xs text-muted-foreground">配置 / 优先级</p>
              <p className="mt-1 truncate font-medium">
                {[status.profile, status.priority].filter(Boolean).join(" · ") || "—"}
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <Badge variant={enabled ? "success" : "secondary"}>
              {enabled ? "已启用" : "已关闭"}
            </Badge>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void load()} loading={loading}>
                刷新状态
              </Button>
              <Button
                variant="outline"
                onClick={() => void disconnect()}
                loading={loading}
                disabled={!enabled}
              >
                <Link2 />
                断开连接
              </Button>
              {!enabled ? (
                <Button onClick={() => void toggle(true)} loading={loading}>
                  <Save />
                  启用上行
                </Button>
              ) : null}
            </div>
          </div>
        </SettingsCard>
        {enabled ? <StationProfiles key={profileRevision} onConnected={load} /> : null}
      </SettingsLayout>
    </div>
  );
}
