import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
} from "@/components/ui/primitives";
import { submitDevice } from "@/features/device/actions";
import { getValues, postApi } from "@/features/device/api";
import { safeBtoa, unmaskPassword } from "@/lib/utils";

const steps = ["蜂窝接入", "无线热点", "确认设置"];
const securityModes = ["OPEN", "WPA2PSK", "WPAPSKWPA2PSK"] as const;

const securityLabels: Record<string, string> = {
  OPEN: "不加密（开放）",
  WPA2PSK: "WPA2-PSK（推荐）",
  WPAPSKWPA2PSK: "WPA / WPA2 混合",
};

const authLabels: Record<string, string> = {
  none: "无认证（NONE）",
  pap: "PAP",
  chap: "CHAP",
  pap_chap: "PAP / CHAP",
};

async function readSetup() {
  const data = await getValues([
    "apn_index",
    "apn_mode",
    "pdp_type",
    "ipv6_pdp_type",
    "ppp_status",
    "SSID1",
    "HideSSID",
    "AuthMode",
    "WPAPSK1_encode",
    "DefaultKeyID",
    "wifi_cur_state",
  ]);
  if (!/^\d+$/.test(data.apn_index) || !data.SSID1 || !["auto", "manual"].includes(data.apn_mode)) {
    throw new Error("无法读取当前 APN 或热点配置，请刷新重试");
  }
  const v4 = `APN_configtmp${data.apn_index}`;
  const v6 = `ipv6_APN_configtmp${data.apn_index}`;
  const profiles = await getValues([v4, v6]);
  const ipv4 = (profiles[v4] || "").split("($)");
  const ipv6 = (profiles[v6] || "").split("($)");
  const protocol = data.pdp_type === "IP" ? "IP" : data.ipv6_pdp_type || data.pdp_type;
  if (!protocol || (!ipv4[0] && !ipv6[0] && data.apn_mode === "manual")) {
    throw new Error("无法读取当前拨号配置");
  }
  return {
    index: data.apn_index,
    mode: data.apn_mode,
    protocol,
    profile: ipv4[0] || ipv6[0] || "",
    apn: ipv4[1] || "",
    auth: (ipv4[4] || "none").toLowerCase(),
    user: ipv4[5] || "",
    pass: ipv4[6] || "",
    apn6: ipv6[1] || "",
    auth6: (ipv6[4] || "none").toLowerCase(),
    user6: ipv6[5] || "",
    pass6: ipv6[6] || "",
    ssid: data.SSID1,
    broadcast: data.HideSSID,
    security: data.AuthMode || "WPA2PSK",
    key: unmaskPassword(data.WPAPSK1_encode),
    defaultKeyId: data.DefaultKeyID || "0",
    connected: ["ppp_connected", "ppp_connecting"].includes(data.ppp_status),
    wifiOff: data.wifi_cur_state === "0",
  };
}

export default function SetupPage() {
  const [revision, setRevision] = useState(0);
  return <SetupWizard key={revision} restart={() => setRevision((value) => value + 1)} />;
}

function SetupWizard({ restart }: { restart: () => void }) {
  const [form, setForm] = useState<Awaited<ReturnType<typeof readSetup>>>();
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let current = true;
    setError("");
    readSetup()
      .then((value) => {
        if (current) setForm(value);
      })
      .catch((reason) => {
        if (current) setError(reason instanceof Error ? reason.message : "读取失败");
      });
    return () => {
      current = false;
    };
  }, []);

  if (!form) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Quick setup"
          title="首次快速设置"
          description="从当前设备配置开始，一次保存蜂窝网络和 Wi-Fi 设置。"
        />
        <SettingsCard title="首次快速设置" loading={!error}>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{error || "正在读取当前配置…"}</p>
            {error ? (
              <Button variant="outline" onClick={restart}>
                重新读取
              </Button>
            ) : null}
          </div>
        </SettingsCard>
      </div>
    );
  }

  const update = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });
  const v6 = form.protocol === "IPv6";
  const apnKey = v6 ? "apn6" : "apn";
  const authKey = v6 ? "auth6" : "auth";
  const userKey = v6 ? "user6" : "user";
  const passKey = v6 ? "pass6" : "pass";
  const modeLocked = form.connected || (!form.profile && form.mode === "auto");
  const profileLocked = form.connected || Number(form.index) < 1;

  async function advance(event: React.FormEvent) {
    event.preventDefault();
    if (!form || busy) return;
    if (step === 0 && form.mode === "manual" && !profileLocked) {
      if (!form[apnKey].trim()) {
        toast.error("请输入运营商 APN");
        return;
      }
      if ([form[apnKey], form[userKey], form[passKey]].some((item) => item.includes("($)"))) {
        toast.error("APN 参数不能包含 ($)");
        return;
      }
    }
    if (step === 1 && !form.wifiOff) {
      const ssid = form.ssid;
      if (
        !ssid.trim() ||
        ssid.startsWith(" ") ||
        ssid.endsWith(" ") ||
        new TextEncoder().encode(ssid).length > 32 ||
        /[$&,:;"'\\]/.test(ssid)
      ) {
        toast.error("热点名称限 1–32 字节，首尾不能有空格且不能含特殊符号 $ & , : ; \" ' \\");
        return;
      }
      if (form.security !== "OPEN" && !/^(?:[\x20-\x7e]{8,63}|[a-fA-F0-9]{64})$/.test(form.key)) {
        toast.error("无线密码需为 8–63 位 ASCII 字符或 64 位十六进制密钥");
        return;
      }
    }
    if (step < 2) {
      setStep(step + 1);
      return;
    }

    setBusy(true);
    setError("");
    try {
      const live = await getValues(["apn_index", "WscModeOption", "ppp_status"]);
      if (
        live.apn_index !== form.index ||
        live.WscModeOption === "1" ||
        (!form.connected && ["ppp_connected", "ppp_connecting"].includes(live.ppp_status))
      ) {
        throw new Error("设备状态已变化或 WPS 正在使用，请重新读取配置");
      }
      const dual = form.protocol === "IPv4v6";
      await submitDevice(
        postApi({
          goformId: "QUICK_SETUP_EX",
          index: form.index,
          pdp_type: form.protocol,
          apn_mode: form.mode,
          profile_name: form.profile,
          wan_apn: form.apn,
          ppp_auth_mode: form.auth,
          ppp_username: form.user,
          ppp_passtmp: form.pass,
          ipv6_wan_apn: dual ? form.apn : form.apn6,
          ipv6_ppp_auth_mode: dual ? form.auth : form.auth6,
          ipv6_ppp_username: dual ? form.user : form.user6,
          ipv6_ppp_passtmp: dual ? form.pass : form.pass6,
          SSID_name: form.ssid,
          SSID_Broadcast: form.broadcast,
          Encryption_Mode_hid: form.security,
          security_shared_mode: "NONE",
          WPA_PreShared_Key: form.security === "OPEN" ? "" : safeBtoa(form.key),
          WPA_ENCRYPTION_hid:
            form.security === "OPEN" ? "NONE" : form.security === "WPA2PSK" ? "1" : "2",
          wep_default_key: form.defaultKeyId || "0",
        }),
        "快速设置已保存",
      );
      setDone(true);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      if (reason instanceof TypeError || /fetch|network/i.test(message)) {
        toast.info("配置已下发，Wi-Fi 重启导致连接中断，请使用新热点重连后核对");
        setDone(true);
      } else {
        setError(message || "未收到保存确认，请重新连接并核对设置");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quick setup"
        title="首次快速设置"
        description="从当前设备配置开始，按步骤一次保存蜂窝网络与无线热点设置。"
        actions={
          <div className="flex flex-wrap gap-1.5">
            {steps.map((label, index) => (
              <Badge key={label} variant={index === step && !done ? "default" : "outline"}>
                {index + 1}. {label}
              </Badge>
            ))}
          </div>
        }
      />

      <SettingsLayout
        aside={
          <HelpCard>
            <p>已处于蜂窝连接状态或使用默认预设（索引 0）时，APN 参数将保持锁定以防误断网。</p>
            <p>修改热点名称或密码后，当前无线客户端会短暂断开，请使用新配置重新连接。</p>
          </HelpCard>
        }
      >
        <SettingsCard
          title={done ? "配置已下发" : `步骤 ${step + 1} / 3 · ${steps[step]}`}
          loading={busy}
        >
          {done ? (
            <div className="space-y-4">
              <p className="text-sm leading-6 text-muted-foreground">
                请使用无线热点 <strong className="text-foreground">{form.ssid}</strong>{" "}
                重新连接设备，然后点击重新读取确认配置已生效。
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={restart}>查看当前配置</Button>
                <Button variant="outline" onClick={() => navigate("/network/select")}>
                  前往网络选择
                </Button>
              </div>
            </div>
          ) : (
            <form className="grid max-w-xl gap-5" onSubmit={advance}>
              {step === 0 && (
                <>
                  <FormField label="APN 模式" htmlFor="setup-page-mode">
                    <NativeSelectWrap>
                      <Select
                        id="setup-page-mode"
                        value={form.mode}
                        disabled={modeLocked}
                        onChange={(e) => update("mode", e.target.value)}
                      >
                        <option value="auto">自动匹配</option>
                        <option value="manual">手动设置</option>
                      </Select>
                    </NativeSelectWrap>
                  </FormField>

                  {form.connected ? (
                    <p className="rounded-xl border border-amber-500/20 bg-amber-500/8 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                      当前蜂窝数据已连接，为避免断网保留现有 APN；如需更换请先在总览断开移动数据。
                    </p>
                  ) : null}

                  {!form.connected && Number(form.index) < 1 && form.mode === "manual" ? (
                    <p className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                      当前为系统默认预设 APN（索引 0），仅可读不可编辑；如需自定义 APN，请前往 APN
                      页面新建配置。
                    </p>
                  ) : null}

                  {form.mode === "manual" && (
                    <fieldset disabled={profileLocked} className="grid min-w-0 gap-4">
                      <FormField label={`APN（${form.protocol}）`} htmlFor="setup-page-apn">
                        <Input
                          id="setup-page-apn"
                          required={!profileLocked}
                          maxLength={64}
                          value={form[apnKey]}
                          onChange={(e) => update(apnKey, e.target.value)}
                        />
                      </FormField>
                      <FormField label="运营商认证" htmlFor="setup-page-auth">
                        <NativeSelectWrap>
                          <Select
                            id="setup-page-auth"
                            value={form[authKey]}
                            onChange={(e) => update(authKey, e.target.value)}
                          >
                            {["none", "pap", "chap", "pap_chap"].map((x) => (
                              <option key={x} value={x}>
                                {authLabels[x] || x}
                              </option>
                            ))}
                          </Select>
                        </NativeSelectWrap>
                      </FormField>
                      {form[authKey] !== "none" && (
                        <>
                          <FormField label="用户名" htmlFor="setup-page-user">
                            <Input
                              id="setup-page-user"
                              value={form[userKey]}
                              onChange={(e) => update(userKey, e.target.value)}
                            />
                          </FormField>
                          <FormField label="认证密码" htmlFor="setup-page-pass">
                            <PasswordInput
                              id="setup-page-pass"
                              value={form[passKey]}
                              onChange={(e) => update(passKey, e.target.value)}
                            />
                          </FormField>
                        </>
                      )}
                    </fieldset>
                  )}
                </>
              )}

              {step === 1 && (
                <>
                  {form.wifiOff ? (
                    <p className="rounded-xl border border-amber-500/20 bg-amber-500/8 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                      当前 Wi-Fi 射频已关闭，无线配置为只读预览状态；如需修改请先开启 Wi-Fi 热点。
                    </p>
                  ) : null}
                  <fieldset disabled={form.wifiOff} className="grid min-w-0 gap-4">
                    <FormField label="热点名称（SSID）" htmlFor="setup-page-ssid">
                      <Input
                        id="setup-page-ssid"
                        required
                        maxLength={32}
                        value={form.ssid}
                        onChange={(e) => update("ssid", e.target.value)}
                      />
                    </FormField>
                    <FormField label="广播热点名称" htmlFor="setup-page-broadcast">
                      <NativeSelectWrap>
                        <Select
                          id="setup-page-broadcast"
                          value={form.broadcast}
                          onChange={(e) => update("broadcast", e.target.value)}
                        >
                          <option value="0">开启（允许附近设备搜索）</option>
                          <option value="1">关闭（隐藏 SSID）</option>
                        </Select>
                      </NativeSelectWrap>
                    </FormField>
                    <FormField label="无线安全模式" htmlFor="setup-page-security">
                      <NativeSelectWrap>
                        <Select
                          id="setup-page-security"
                          value={form.security}
                          onChange={(e) => update("security", e.target.value)}
                        >
                          {[...new Set([...securityModes, form.security])].map((x) => (
                            <option key={x} value={x}>
                              {securityLabels[x] || x}
                            </option>
                          ))}
                        </Select>
                      </NativeSelectWrap>
                    </FormField>
                    {form.security !== "OPEN" && (
                      <FormField
                        label="无线密码"
                        htmlFor="setup-page-key"
                        description="8–63 位 ASCII 字符，或 64 位十六进制密钥"
                      >
                        <PasswordInput
                          id="setup-page-key"
                          required={!form.wifiOff}
                          value={form.key}
                          onChange={(e) => update("key", e.target.value)}
                        />
                      </FormField>
                    )}
                  </fieldset>
                </>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
                    <div className="bg-background/70 p-3.5">
                      <p className="text-xs text-muted-foreground">APN 模式</p>
                      <p className="mt-1 text-sm font-medium">
                        {form.mode === "auto" ? "自动" : `手动 (${form[apnKey] || "—"})`} ·{" "}
                        {form.protocol}
                      </p>
                    </div>
                    <div className="bg-background/70 p-3.5">
                      <p className="text-xs text-muted-foreground">热点名称</p>
                      <p className="mt-1 truncate text-sm font-medium">{form.ssid}</p>
                    </div>
                    <div className="bg-background/70 p-3.5">
                      <p className="text-xs text-muted-foreground">无线安全</p>
                      <p className="mt-1 text-sm font-medium">
                        {securityLabels[form.security] || form.security}
                      </p>
                    </div>
                    <div className="bg-background/70 p-3.5">
                      <p className="text-xs text-muted-foreground">SSID 广播</p>
                      <p className="mt-1 text-sm font-medium">
                        {form.broadcast === "0" ? "开启广播" : "隐藏热点"}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {form.wifiOff ? "当前 Wi-Fi 已关闭。" : ""}
                    保存后无线连接可能中断，请使用确认后的设置重新连接。
                  </p>
                </div>
              )}

              {error ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
                >
                  <span>{error}</span>
                  <Button type="button" size="sm" variant="outline" onClick={restart}>
                    重新读取
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2">
                {step > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setStep(step - 1)}
                  >
                    上一步
                  </Button>
                ) : null}
                <Button type="submit" disabled={busy} loading={busy}>
                  {step === 2 ? "确认并保存" : "下一步"}
                </Button>
              </div>
            </form>
          )}
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}
