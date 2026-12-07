import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BatteryCharging,
  ChevronRight,
  CircleGauge,
  EthernetPort,
  KeyRound,
  QrCode,
  RadioTower,
  Settings2,
  Signal,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { PageHeader, SettingsCard } from "@/components/page";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Progress,
  Switch,
} from "@/components/ui/primitives";
import { postApi } from "@/features/device/api";
import { useDeviceStore } from "@/features/device/store";
import {
  cn,
  formatBytes,
  formatDuration,
  formatResideBand,
  formatRsrqDb,
  formatSignalDbm,
  formatThroughput,
  normalizeCarrier,
  resultSucceeded,
} from "@/lib/utils";

function signalLevel(value?: string) {
  const num = Number(value || -120);
  const rssi = Number.isFinite(num) && num > 0 ? -num : num;
  if (rssi >= -70) return 4;
  if (rssi >= -85) return 3;
  if (rssi >= -100) return 2;
  if (rssi >= -110) return 1;
  return 0;
}

function SignalBars({ value }: { value?: string }) {
  const level = signalLevel(value);
  return (
    <div className="flex h-9 items-end gap-1" role="img" aria-label={`信号等级 ${level} / 4`}>
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={cn(
            "w-1.5 rounded-full bg-muted transition-colors",
            bar <= level && "bg-primary",
          )}
          style={{ height: `${bar * 20 + 12}%` }}
        />
      ))}
    </div>
  );
}

function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "primary",
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "primary" | "blue" | "amber" | "violet";
}) {
  const toneClass = {
    primary: "bg-primary/10 text-primary",
    blue: "bg-blue-500/10 text-blue-600 dark:text-blue-300",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
    violet: "bg-violet-500/10 text-violet-600 dark:text-violet-300",
  }[tone];
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <div
          className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", toneClass)}
        >
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 truncate text-xl font-semibold tracking-tight">{value}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function parseDataLimit(value?: string) {
  if (!value) return 0;
  const [amount, factor = "1"] = value.split("_");
  return Number(amount || 0) * Number(factor || 1) * 1024 * 1024;
}

function parseTimeLimitSeconds(value?: string) {
  if (!value) return 0;
  const [amount, factor = "60"] = value.split("_");
  return Number(amount || 0) * Number(factor || 60);
}

export default function DashboardPage() {
  const [wifiLoading, setWifiLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [qrVisible, setQrVisible] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const navigate = useNavigate();
  const snapshot = useDeviceStore((state) => state.snapshot);
  const passwordChanged = useDeviceStore((state) => state.passwordChanged);
  const network = snapshot.network;
  const info = snapshot.info;
  const signal = snapshot.signal;
  const wifiEnabled = network.wifi_cur_state === "1";
  const dataEnabled = network.ppp_status === "ppp_connected";
  const noSim = network.modem_main_state === "modem_sim_undetected";
  const roaming =
    network.simcard_roam === "Roaming" ||
    network.simcard_roam === "1" ||
    signal.simcard_roam === "Roaming";
  const connectedClients = snapshot.wifiClients.length + snapshot.lanClients.length;
  const isTimePlan = network.data_volume_limit_unit === "time";
  const rawUsedBytes =
    Number(network.monthly_tx_bytes || 0) +
    Number(network.monthly_rx_bytes || 0) +
    Number(network.traffic_alined_delta || 0);
  const usedBytes = Math.max(0, Number.isFinite(rawUsedBytes) ? rawUsedBytes : 0);
  const limitBytes = parseDataLimit(network.data_volume_limit_size);
  const usedSeconds = Number(network.monthly_time || 0);
  const limitSeconds = parseTimeLimitSeconds(network.data_volume_limit_size);
  const usagePercent = isTimePlan
    ? limitSeconds
      ? (usedSeconds / limitSeconds) * 100
      : 0
    : limitBytes
      ? (usedBytes / limitBytes) * 100
      : 0;

  const rsrp = signal.lte_rsrp || info.lte_rsrp;
  const rssi = signal.rssi || info.detail_cell_rssi || info.rssi;
  const rsrq = signal.detail_cell_rsrq || info.detail_cell_rsrq;
  const sinr = signal.detail_cell_sinr || info.detail_cell_sinr;
  const pci = signal.detail_cell_pci || info.detail_cell_pci;
  const cellId = signal.detail_cell_id || info.detail_cell_id;
  const resideBand = formatResideBand(signal.reside_band);
  const primarySignal = rsrp || rssi;
  const ssid = network.SSID1 || info.SSID1 || info.m_SSID || "未读取";
  const carrier = normalizeCarrier(network.network_provider, noSim);

  async function setWifi(enabled: boolean) {
    setWifiLoading(true);
    try {
      const result = await postApi({
        goformId: "SET_WIFI_INFO",
        wifiEnabled: enabled ? "1" : "0",
      });
      if (!resultSucceeded(result)) throw new Error("设备拒绝了 Wi-Fi 状态变更");
      toast.success(enabled ? "Wi-Fi 已开启" : "Wi-Fi 已关闭");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setWifiLoading(false);
    }
  }

  async function setMobileData(enabled: boolean) {
    setDataLoading(true);
    try {
      const result = await postApi({
        goformId: enabled ? "CONNECT_NETWORK" : "DISCONNECT_NETWORK",
        notCallback: "true",
      });
      if (!resultSucceeded(result)) throw new Error("设备拒绝了蜂窝网络状态变更");
      toast.success(enabled ? "蜂窝数据正在连接" : "蜂窝数据已断开");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setDataLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Live network"
        title="设备总览"
        description="从蜂窝网络、Wi-Fi 和流量三个维度查看随身设备的实时运行状态。"
        actions={
          <>
            <Button variant="outline" onClick={() => navigate("/network/data-plan")}>
              <CircleGauge />
              流量套餐
            </Button>
            <Button variant="outline" onClick={() => navigate("/advanced")}>
              <Settings2 />
              高级设置
            </Button>
            {roaming ? <Badge variant="warning">漫游中</Badge> : null}
            <Badge variant={dataEnabled ? "success" : "warning"}>
              <span className="size-1.5 rounded-full bg-current" />
              {dataEnabled ? "设备在线" : "数据未连接"}
            </Badge>
          </>
        }
      />

      {!passwordChanged && !bannerDismissed ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" />
            <div className="text-sm">
              <p className="font-medium text-amber-900 dark:text-amber-100">
                建议修改默认设备管理密码
              </p>
              <p className="mt-0.5 text-xs text-amber-800/85 dark:text-amber-200/80">
                检测到设备仍在使用初始登录密码，为防止局域网未授权修改设置，建议尽快更新密码。
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button size="sm" onClick={() => navigate("/account/password")}>
              立即修改
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setBannerDismissed(true)}>
              稍后提醒
            </Button>
          </div>
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="蜂窝信号"
          value={noSim ? "无 SIM" : formatSignalDbm(primarySignal)}
          detail={
            [signal.sub_network_type || info.sub_network_type, resideBand !== "—" ? resideBand : ""]
              .filter(Boolean)
              .join(" · ") || "等待网络制式"
          }
          icon={Signal}
        />
        <StatCard
          label="运营商"
          value={carrier}
          detail={`${network.network_type || "蜂窝网络"}${roaming ? " · 漫游" : ""}`}
          icon={RadioTower}
          tone="blue"
        />
        <StatCard
          label="接入设备"
          value={`${connectedClients} 台`}
          detail={`Wi-Fi ${snapshot.wifiClients.length} · 有线 ${snapshot.lanClients.length}`}
          icon={Smartphone}
          tone="violet"
        />
        <StatCard
          label="设备电量"
          value={`${network.battery_vol_percent || network.battery_pers || "—"}%`}
          detail={network.battery_charging === "1" ? "正在充电" : "电池供电"}
          icon={BatteryCharging}
          tone="amber"
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)]">
        <SettingsCard
          title="实时吞吐"
          description="最近 30 个采样点，单位 KB/s"
          actions={
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-2 rounded-full bg-primary" />
                下载
              </span>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-2 rounded-full bg-blue-500" />
                上传
              </span>
            </div>
          }
        >
          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-border bg-background/55 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ArrowDownToLine className="size-3.5 text-primary" />
                当前下载
              </div>
              <p className="mt-2 font-mono text-lg font-semibold">
                {formatThroughput(network.realtime_rx_thrpt)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/55 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ArrowUpFromLine className="size-3.5 text-blue-500" />
                当前上传
              </div>
              <p className="mt-2 font-mono text-lg font-semibold">
                {formatThroughput(network.realtime_tx_thrpt)}
              </p>
            </div>
          </div>
          <div className="h-[240px] w-full sm:h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={snapshot.samples} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="download" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="upload" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={34}
                />
                <YAxis
                  width={44}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid var(--border)",
                    background: "var(--popover)",
                    color: "var(--popover-foreground)",
                    fontSize: 12,
                  }}
                  formatter={(value) => [`${Number(value || 0).toFixed(2)} KB/s`]}
                />
                <Area
                  type="monotone"
                  dataKey="download"
                  name="下载"
                  stroke="var(--chart-1)"
                  fill="url(#download)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="upload"
                  name="上传"
                  stroke="var(--chart-2)"
                  fill="url(#upload)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SettingsCard>

        <div className="grid gap-5">
          <SettingsCard title="网络控制" description="快速切换核心无线能力">
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl border border-border bg-background/55 p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  {wifiEnabled ? <Wifi /> : <WifiOff />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Wi-Fi 热点</p>
                  <p className="truncate text-xs text-muted-foreground">{ssid}</p>
                </div>
                <Switch
                  label="切换 Wi-Fi 热点"
                  checked={wifiEnabled}
                  disabled={wifiLoading}
                  onCheckedChange={setWifi}
                />
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-border bg-background/55 p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-300">
                  <RadioTower />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">蜂窝数据</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {dataEnabled ? "已连接到移动网络" : "当前未连接"}
                  </p>
                </div>
                <Switch
                  label="切换蜂窝数据"
                  checked={dataEnabled}
                  disabled={dataLoading}
                  onCheckedChange={setMobileData}
                />
              </div>
            </div>
          </SettingsCard>

          <SettingsCard
            title="信号与基站"
            description={signal.sub_network_type || info.sub_network_type || "蜂窝无线信号"}
            actions={<SignalBars value={primarySignal} />}
          >
            <div className="grid grid-cols-2 gap-2.5 text-center sm:grid-cols-3">
              {[
                ["RSSI", formatSignalDbm(rssi)],
                ["RSRP", formatSignalDbm(rsrp)],
                ["RSRQ", formatRsrqDb(rsrq)],
                ["SINR", sinr || "—"],
                ["PCI", pci || "—"],
                ["频段", resideBand],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-xl bg-muted/45 px-2 py-2.5">
                  <p className="text-[10px] font-semibold tracking-wider text-muted-foreground">
                    {label}
                  </p>
                  <p className="mt-1 truncate font-mono text-xs font-semibold sm:text-sm">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          </SettingsCard>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>接入设备</CardTitle>
              <CardDescription className="mt-1">最近在线的 Wi-Fi 与有线客户端</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate("/wifi/clients")}>
              全部设备
              <ChevronRight />
            </Button>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border">
              {[...snapshot.wifiClients, ...snapshot.lanClients].slice(0, 5).map((client) => (
                <div
                  key={client.mac_addr || `${client.ip_addr}-${client.hostname}`}
                  className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    {snapshot.wifiClients.includes(client) ? (
                      <Wifi className="size-4" />
                    ) : (
                      <EthernetPort className="size-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{client.hostname || "未知设备"}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {client.mac_addr || "—"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-xs">{client.ip_addr || "—"}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {formatDuration(client.duration || client.connect_time)}
                    </p>
                  </div>
                </div>
              ))}
              {!connectedClients ? (
                <div className="py-10 text-center text-sm text-muted-foreground">暂无接入设备</div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>本月用量</CardTitle>
            <CardDescription>
              {isTimePlan ? "蜂窝在线时长套餐统计" : "蜂窝数据套餐统计"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-3xl font-semibold tracking-tight">
                  {isTimePlan ? formatDuration(usedSeconds) : formatBytes(usedBytes)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {isTimePlan
                    ? limitSeconds
                      ? `套餐时长 ${formatDuration(limitSeconds)}`
                      : "尚未设置时长套餐"
                    : limitBytes
                      ? `套餐总量 ${formatBytes(limitBytes)}`
                      : "尚未设置流量套餐"}
                </p>
              </div>
              <CircleGauge className="size-8 shrink-0 text-primary" />
            </div>
            <Progress value={usagePercent} className="mt-5 h-2.5" />
            <div className="mt-3 flex justify-between text-xs text-muted-foreground">
              <span>{Math.min(usagePercent, 999).toFixed(1)}% 已用</span>
              <span>
                {isTimePlan
                  ? `已用流量 ${formatBytes(usedBytes)}`
                  : `运行 ${formatDuration(usedSeconds)}`}
              </span>
            </div>
            <Button
              variant="outline"
              className="mt-5 w-full"
              onClick={() => navigate("/network/data-plan")}
            >
              管理流量套餐
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className={cn("grid gap-5", qrVisible && "xl:grid-cols-[minmax(0,1fr)_280px]")}>
        <Card>
          <CardHeader>
            <CardTitle>设备身份</CardTitle>
            <CardDescription>蜂窝模块与固件的只读标识信息</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 xl:grid-cols-4">
              {[
                ["IMEI", info.imei],
                ["ICCID", info.ziccid],
                ["IMSI", info.sim_imsi || info.imsi],
                ["Cell ID", cellId],
                ["局域网地址", info.lan_ipaddr || network.lan_ipaddr],
                ["WAN IPv4", signal.wan_ipaddr || info.wan_ipaddr || info.static_wan_ipaddr],
                ["WAN IPv6", signal.ipv6_wan_ipaddr || info.ipv6_wan_ipaddr],
                ["软件版本", info.cr_version],
                ["硬件版本", info.hw_version],
                ["本地域名", info.LocalDomain],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 bg-card px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {label}
                  </p>
                  <p className="mt-1 truncate font-mono text-xs" title={value || "—"}>
                    {value || "—"}
                  </p>
                </div>
              ))}
              <div aria-hidden="true" className="hidden bg-card xl:col-span-2 xl:block" />
            </div>
          </CardContent>
        </Card>

        {qrVisible ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="size-4 text-primary" />
                扫码连 Wi-Fi
              </CardTitle>
              <CardDescription>{ssid}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center justify-center pt-1">
              <div className="rounded-2xl border border-border bg-white p-3">
                <img
                  src="./pic/qrcode_ssid_wifikey.png"
                  alt={`连接 ${ssid} 二维码`}
                  className="size-36 object-contain"
                  onError={() => setQrVisible(false)}
                />
              </div>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                使用手机相机扫描加入无线热点
              </p>
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  );
}
