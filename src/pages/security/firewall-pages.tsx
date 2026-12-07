import {
  ArrowLeft,
  ArrowRightLeft,
  Baby,
  Clock,
  Filter,
  Gauge,
  Globe2,
  Link2,
  MapPinned,
  Network,
  Plus,
  Save,
  Shield,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import { toast } from "sonner";
import { EmptyState, HelpCard, PageHeader, SettingsCard, SettingsLayout } from "@/components/page";
import {
  Badge,
  Button,
  buttonVariants,
  FormField,
  Input,
  NativeSelectWrap,
  Select,
  Switch,
} from "@/components/ui/primitives";
import { submitDevice } from "@/features/device/actions";
import { getApi, getValues, postApi } from "@/features/device/api";
import { useConfirm } from "@/features/feedback/confirm-provider";
import { cn, isIpv4 } from "@/lib/utils";

const firewallLinks = [
  {
    path: "/security/port-filter",
    title: "端口过滤",
    description: "按 IP / 端口 / 协议放行或拦截",
    icon: Filter,
  },
  {
    path: "/security/port-forward",
    title: "端口转发",
    description: "将外网端口映射到内网主机",
    icon: ArrowRightLeft,
  },
  {
    path: "/security/port-map",
    title: "端口映射",
    description: "虚拟服务器 / Port Map 规则",
    icon: MapPinned,
  },
  {
    path: "/security/upnp",
    title: "UPnP",
    description: "允许应用自动申请端口映射",
    icon: Network,
  },
  {
    path: "/security/dmz",
    title: "DMZ",
    description: "将一台主机暴露到公网侧",
    icon: Shield,
  },
  {
    path: "/security/rate-limit",
    title: "速率限制",
    description: "限制指定 IP 的上下行速度",
    icon: Gauge,
  },
  {
    path: "/security/url-filter",
    title: "URL 过滤",
    description: "按网址关键字拦截访问",
    icon: Globe2,
  },
  {
    path: "/security/parental",
    title: "家长控制",
    description: "儿童组设备、时段限制与站点白名单",
    icon: Baby,
  },
];

function BackToFirewall() {
  return (
    <NavLink to="/security/firewall" className={buttonVariants({ variant: "outline", size: "sm" })}>
      <ArrowLeft />
      返回防火墙
    </NavLink>
  );
}

/** 防火墙入口 · 原厂 #filter_main */
export function FirewallHubPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Security"
        title="防火墙"
        description="管理端口过滤、转发、映射、UPnP、DMZ、限速与家长控制。"
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {firewallLinks.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              cn(
                "rounded-2xl border border-border bg-card p-4 transition hover:border-primary/30 hover:bg-primary/5",
                isActive && "border-primary/40 bg-primary/8",
              )
            }
          >
            <item.icon className="size-5 text-primary" />
            <p className="mt-3 font-medium">{item.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
          </NavLink>
        ))}
      </div>
    </div>
  );
}

interface NamedRule {
  index: number;
  raw: string;
  ipVersion?: "ipv4" | "ipv6";
}

function collectRules(
  data: Record<string, string>,
  prefix: string,
  count = 10,
  ipVersion?: "ipv4" | "ipv6",
): NamedRule[] {
  const rules: NamedRule[] = [];
  for (let index = 0; index < count; index += 1) {
    const raw = data[`${prefix}${index}`];
    if (raw) rules.push({ index, raw, ipVersion });
  }
  return rules;
}

function isValidPortNumber(value: string, allowZero = false) {
  if (!/^\d+$/.test(value.trim())) return false;
  const num = Number(value.trim());
  return Number.isInteger(num) && num >= (allowZero ? 0 : 1) && num <= 65535;
}

function isBasicIpv6(value: string) {
  const trimmed = value.trim();
  return trimmed.includes(":") && /^[0-9a-fA-F:./]+$/.test(trimmed);
}

function isMacAddress(value: string) {
  return /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(value.trim());
}

function formatRuleParts(raw: string): Array<{ id: string; text: string }> {
  if (!raw.includes(",")) return [];
  const items: Array<{ id: string; text: string }> = [];
  const tokens = raw.split(",");
  for (let pos = 0; pos < tokens.length; pos += 1) {
    const text = tokens[pos]?.trim();
    if (text) items.push({ id: `col-${pos}-${text}`, text });
  }
  return items;
}

/** IP / 端口过滤 */
export function PortFilterPage() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [policy, setPolicy] = useState("0");
  const [rules, setRules] = useState<NamedRule[]>([]);
  const [form, setForm] = useState({
    mac: "",
    destIp: "",
    sourceIp: "",
    destFrom: "0",
    destTo: "0",
    sourceFrom: "0",
    sourceTo: "0",
    action: "Drop",
    protocol: "TCP",
    comment: "",
    ipVersion: "ipv4" as "ipv4" | "ipv6",
  });
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fields = [
        "IPPortFilterEnable",
        "DefaultFirewallPolicy",
        ...Array.from({ length: 10 }, (_, index) => `IPPortFilterRules_${index}`),
        ...Array.from({ length: 10 }, (_, index) => `IPPortFilterRulesv6_${index}`),
      ];
      const data = await getValues(fields, true);
      setEnabled(data.IPPortFilterEnable === "1");
      setPolicy(data.DefaultFirewallPolicy || "0");
      setRules([
        ...collectRules(data, "IPPortFilterRules_", 10, "ipv4"),
        ...collectRules(data, "IPPortFilterRulesv6_", 10, "ipv6"),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveBasic() {
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "BASIC_SETTING",
          portFilterEnabled: enabled ? "1" : "0",
          defaultFirewallPolicy: policy,
        }),
        "端口过滤开关已保存",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setLoading(false);
    }
  }

  async function addRule(event: React.FormEvent) {
    event.preventDefault();
    const sourceIp = form.sourceIp.trim();
    const destIp = form.destIp.trim();
    const mac = form.mac.trim().toUpperCase();
    const checkIp = form.ipVersion === "ipv6" ? isBasicIpv6 : isIpv4;

    if (sourceIp && !checkIp(sourceIp)) {
      toast.error(`源 IP 格式无效（${form.ipVersion.toUpperCase()}）`);
      return;
    }
    if (destIp && !checkIp(destIp)) {
      toast.error(`目的 IP 格式无效（${form.ipVersion.toUpperCase()}）`);
      return;
    }
    if (mac && !isMacAddress(mac)) {
      toast.error("MAC 地址格式应为 AA:BB:CC:DD:EE:FF");
      return;
    }
    if (form.protocol === "TCP" || form.protocol === "UDP") {
      if (
        !isValidPortNumber(form.sourceFrom, true) ||
        !isValidPortNumber(form.sourceTo, true) ||
        !isValidPortNumber(form.destFrom, true) ||
        !isValidPortNumber(form.destTo, true)
      ) {
        toast.error("端口号需为 0–65535 的整数");
        return;
      }
      if (
        Number(form.sourceFrom) > Number(form.sourceTo) ||
        Number(form.destFrom) > Number(form.destTo)
      ) {
        toast.error("起始端口不能大于结束端口");
        return;
      }
    }

    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ADD_IP_PORT_FILETER_V4V6",
          ip_version: form.ipVersion,
          mac_address: mac,
          dip_address: destIp,
          sip_address: sourceIp,
          dFromPort: form.destFrom.trim() || "0",
          dToPort: form.destTo.trim() || "0",
          sFromPort: form.sourceFrom.trim() || "0",
          sToPort: form.sourceTo.trim() || "0",
          action: form.action,
          protocol: form.protocol,
          comment: form.comment.trim(),
        }),
        "过滤规则已添加",
      );
      setForm((prev) => ({
        ...prev,
        mac: "",
        destIp: "",
        sourceIp: "",
        destFrom: "0",
        destTo: "0",
        sourceFrom: "0",
        sourceTo: "0",
        comment: "",
      }));
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setLoading(false);
    }
  }

  async function deleteRule(rule: NamedRule) {
    if (
      !(await confirm({
        title: "删除过滤规则？",
        description: `将删除 ${rule.ipVersion === "ipv6" ? "IPv6" : "IPv4"} 索引 #${rule.index} 的规则。`,
        confirmLabel: "删除",
        destructive: true,
      }))
    )
      return;
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "DEL_IP_PORT_FILETER_V4V6",
          delete_id: rule.ipVersion === "ipv6" ? "" : `${rule.index};`,
          delete_id_v6: rule.ipVersion === "ipv6" ? `${rule.index};` : "",
        }),
        "规则已删除",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setLoading(false);
    }
  }

  const isPortProtocol = form.protocol === "TCP" || form.protocol === "UDP";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Port filter"
        title="端口过滤"
        description="按地址、端口与协议允许或丢弃流量。"
        actions={<BackToFirewall />}
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>默认策略决定未匹配规则时的行为。</p>
            <p>支持分别添加 IPv4 与 IPv6 过滤规则；仅 TCP / UDP 协议可指定端口范围。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="过滤开关" description="控制端口过滤总开关与默认动作" loading={loading}>
          <div className="grid gap-5">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">启用端口过滤</p>
                <p className="mt-1 text-xs text-muted-foreground">关闭后下列过滤规则不生效</p>
              </div>
              <Switch
                label="启用端口过滤"
                checked={enabled}
                disabled={loading}
                onCheckedChange={setEnabled}
              />
            </div>
            <FormField label="默认策略" htmlFor="filter-default-policy">
              <NativeSelectWrap>
                <Select
                  id="filter-default-policy"
                  value={policy}
                  onChange={(event) => setPolicy(event.target.value)}
                >
                  <option value="0">接受（Accept）</option>
                  <option value="1">丢弃（Drop）</option>
                </Select>
              </NativeSelectWrap>
            </FormField>
            <div className="flex justify-end">
              <Button onClick={saveBasic} loading={loading}>
                <Save />
                保存开关
              </Button>
            </div>
          </div>
        </SettingsCard>

        <SettingsCard title="添加规则" description="创建新的 IP / 端口过滤条目" loading={loading}>
          <form onSubmit={addRule} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="IP 版本" htmlFor="pf-ip-version">
                <NativeSelectWrap>
                  <Select
                    id="pf-ip-version"
                    value={form.ipVersion}
                    onChange={(event) =>
                      setForm((value) => ({
                        ...value,
                        ipVersion: event.target.value === "ipv6" ? "ipv6" : "ipv4",
                      }))
                    }
                  >
                    <option value="ipv4">IPv4</option>
                    <option value="ipv6">IPv6</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
              <FormField label="协议" htmlFor="pf-protocol">
                <NativeSelectWrap>
                  <Select
                    id="pf-protocol"
                    value={form.protocol}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, protocol: event.target.value }))
                    }
                  >
                    <option value="None">None（全部）</option>
                    <option value="TCP">TCP</option>
                    <option value="UDP">UDP</option>
                    <option value="ICMP">ICMP</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
              <FormField label="动作" htmlFor="pf-action">
                <NativeSelectWrap>
                  <Select
                    id="pf-action"
                    value={form.action}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, action: event.target.value }))
                    }
                  >
                    <option value="Drop">丢弃</option>
                    <option value="Accept">接受</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="源 IP" htmlFor="pf-source-ip">
                <Input
                  id="pf-source-ip"
                  value={form.sourceIp}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, sourceIp: event.target.value }))
                  }
                  placeholder={form.ipVersion === "ipv6" ? "2001:db8::1（可选）" : "可选"}
                />
              </FormField>
              <FormField label="目的 IP" htmlFor="pf-dest-ip">
                <Input
                  id="pf-dest-ip"
                  value={form.destIp}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, destIp: event.target.value }))
                  }
                  placeholder={form.ipVersion === "ipv6" ? "2001:db8::2（可选）" : "可选"}
                />
              </FormField>
            </div>
            {isPortProtocol ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="源端口起止" htmlFor="pf-source-from">
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      id="pf-source-from"
                      inputMode="numeric"
                      aria-label="源端口起始"
                      value={form.sourceFrom}
                      onChange={(event) =>
                        setForm((value) => ({ ...value, sourceFrom: event.target.value }))
                      }
                      placeholder="起始"
                    />
                    <Input
                      inputMode="numeric"
                      aria-label="源端口结束"
                      value={form.sourceTo}
                      onChange={(event) =>
                        setForm((value) => ({ ...value, sourceTo: event.target.value }))
                      }
                      placeholder="结束"
                    />
                  </div>
                </FormField>
                <FormField label="目的端口起止" htmlFor="pf-dest-from">
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      id="pf-dest-from"
                      inputMode="numeric"
                      aria-label="目的端口起始"
                      value={form.destFrom}
                      onChange={(event) =>
                        setForm((value) => ({ ...value, destFrom: event.target.value }))
                      }
                      placeholder="起始"
                    />
                    <Input
                      inputMode="numeric"
                      aria-label="目的端口结束"
                      value={form.destTo}
                      onChange={(event) =>
                        setForm((value) => ({ ...value, destTo: event.target.value }))
                      }
                      placeholder="结束"
                    />
                  </div>
                </FormField>
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="MAC（可选）" htmlFor="pf-mac">
                <Input
                  id="pf-mac"
                  className="font-mono"
                  value={form.mac}
                  onChange={(event) => setForm((value) => ({ ...value, mac: event.target.value }))}
                  placeholder="AA:BB:CC:DD:EE:FF"
                />
              </FormField>
              <FormField label="备注" htmlFor="pf-comment">
                <Input
                  id="pf-comment"
                  value={form.comment}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, comment: event.target.value }))
                  }
                  placeholder="可选"
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Plus />
                添加规则
              </Button>
            </div>
          </form>
        </SettingsCard>

        <SettingsCard title="现有规则" description={`共 ${rules.length} 条`} loading={loading}>
          {rules.length ? (
            <div className="space-y-2.5">
              {rules.map((rule) => {
                const parts = formatRuleParts(rule.raw);
                return (
                  <div
                    key={`${rule.ipVersion}-${rule.index}`}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">#{rule.index}</Badge>
                        <Badge variant="outline">
                          {rule.ipVersion === "ipv6" ? "IPv6" : "IPv4"}
                        </Badge>
                      </div>
                      {parts.length ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {parts.map((part) => (
                            <span
                              key={part.id}
                              className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground"
                            >
                              {part.text}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 break-all font-mono text-xs text-muted-foreground">
                          {rule.raw}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0 text-destructive"
                      onClick={() => deleteRule(rule)}
                      aria-label={`删除规则 #${rule.index}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState title="暂无规则" description="添加后会显示设备返回的过滤规则。" />
          )}
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** 端口转发 */
export function PortForwardPage() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [rules, setRules] = useState<NamedRule[]>([]);
  const [form, setForm] = useState({
    ip: "",
    portStart: "",
    portEnd: "",
    protocol: "TCP",
    comment: "",
  });
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fields = [
        "PortForwardEnable",
        ...Array.from({ length: 10 }, (_, index) => `PortForwardRules_${index}`),
      ];
      const data = await getValues(fields, true);
      setEnabled(data.PortForwardEnable === "1");
      setRules(collectRules(data, "PortForwardRules_"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取失败");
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
        postApi({ goformId: "VIRTUAL_SERVER", PortForwardEnable: next ? "1" : "0" }),
        next ? "端口转发已启用" : "端口转发已关闭",
      );
    } catch (error) {
      setEnabled(!next);
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setLoading(false);
    }
  }

  async function addRule(event: React.FormEvent) {
    event.preventDefault();
    if (!isIpv4(form.ip.trim()) || !isValidPortNumber(form.portStart)) {
      toast.error("请填写有效内网 IP 与起始端口（1–65535）");
      return;
    }
    const endPort = form.portEnd.trim() || form.portStart.trim();
    if (!isValidPortNumber(endPort) || Number(form.portStart) > Number(endPort)) {
      toast.error("结束端口需为 1–65535 且不小于起始端口");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "FW_FORWARD_ADD",
          ipAddress: form.ip.trim(),
          portStart: form.portStart.trim(),
          portEnd: endPort,
          protocol: form.protocol,
          comment: form.comment.trim(),
        }),
        "转发规则已添加",
      );
      setForm({ ip: "", portStart: "", portEnd: "", protocol: "TCP", comment: "" });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setLoading(false);
    }
  }

  async function deleteRule(index: number) {
    if (
      !(await confirm({
        title: "删除转发规则？",
        description: `将删除索引 #${index}。`,
        confirmLabel: "删除",
        destructive: true,
      }))
    )
      return;
    setLoading(true);
    try {
      await submitDevice(
        postApi({ goformId: "FW_FORWARD_DEL", delete_id: `${index};` }),
        "规则已删除",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Port forward"
        title="端口转发"
        description="将外网访问转发到指定内网主机与端口。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-3 rounded-full border border-border bg-card px-3 py-1.5">
              <span className="text-xs font-medium">转发开关</span>
              <Switch
                label="启用端口转发"
                checked={enabled}
                disabled={loading}
                onCheckedChange={toggle}
              />
            </div>
            <BackToFirewall />
          </div>
        }
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>蜂窝网络常处于 CGNAT，外网主动访问可能仍不可达。</p>
            <p>结束端口可留空，设备将按起始端口处理。</p>
          </HelpCard>
        }
      >
        <SettingsCard
          title="添加转发"
          description="新增外网端口到内网主机转发规则"
          loading={loading}
        >
          <form onSubmit={addRule} className="grid gap-4">
            <FormField label="内网 IP" htmlFor="fwd-ip">
              <Input
                id="fwd-ip"
                value={form.ip}
                onChange={(event) => setForm((value) => ({ ...value, ip: event.target.value }))}
                placeholder="192.168.0.100"
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="起始端口" htmlFor="fwd-port-start">
                <Input
                  id="fwd-port-start"
                  inputMode="numeric"
                  value={form.portStart}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, portStart: event.target.value }))
                  }
                  placeholder="1–65535"
                />
              </FormField>
              <FormField label="结束端口" htmlFor="fwd-port-end">
                <Input
                  id="fwd-port-end"
                  inputMode="numeric"
                  value={form.portEnd}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, portEnd: event.target.value }))
                  }
                  placeholder="可选"
                />
              </FormField>
              <FormField label="协议" htmlFor="fwd-protocol">
                <NativeSelectWrap>
                  <Select
                    id="fwd-protocol"
                    value={form.protocol}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, protocol: event.target.value }))
                    }
                  >
                    <option value="TCP">TCP</option>
                    <option value="UDP">UDP</option>
                    <option value="TCP&UDP">TCP & UDP</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
            </div>
            <FormField label="备注" htmlFor="fwd-comment">
              <Input
                id="fwd-comment"
                value={form.comment}
                onChange={(event) =>
                  setForm((value) => ({ ...value, comment: event.target.value }))
                }
                placeholder="可选"
              />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Plus />
                添加规则
              </Button>
            </div>
          </form>
        </SettingsCard>
        <SettingsCard title="现有规则" description={`共 ${rules.length} 条`} loading={loading}>
          {rules.length ? (
            <div className="space-y-2">
              {rules.map((rule) => (
                <div
                  key={rule.index}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <Badge variant="secondary">#{rule.index}</Badge>
                    <p className="mt-1.5 break-all font-mono text-xs text-muted-foreground">
                      {rule.raw}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-destructive"
                    onClick={() => deleteRule(rule.index)}
                    aria-label={`删除转发规则 #${rule.index}`}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="暂无转发规则" description="添加后显示在这里。" />
          )}
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** 端口映射 */
export function PortMapPage() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [rules, setRules] = useState<NamedRule[]>([]);
  const [form, setForm] = useState({
    sourcePort: "",
    destIp: "",
    destPort: "",
    protocol: "TCP",
    comment: "",
  });
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fields = [
        "PortMapEnable",
        ...Array.from({ length: 10 }, (_, index) => `PortMapRules_${index}`),
      ];
      const data = await getValues(fields, true);
      setEnabled(data.PortMapEnable === "1");
      setRules(collectRules(data, "PortMapRules_"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleEnabled(next: boolean) {
    setEnabled(next);
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ADD_PORT_MAP",
          portMapEnabled: next ? "1" : "0",
        }),
        next ? "端口映射已启用" : "端口映射已关闭",
      );
      await load();
    } catch (error) {
      setEnabled(!next);
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setLoading(false);
    }
  }

  async function addRule(event: React.FormEvent) {
    event.preventDefault();
    if (
      !isValidPortNumber(form.sourcePort) ||
      !isIpv4(form.destIp.trim()) ||
      !isValidPortNumber(form.destPort)
    ) {
      toast.error("请填写有效源端口、目标 IP 与目标端口（1–65535）");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ADD_PORT_MAP",
          portMapEnabled: "1",
          fromPort: form.sourcePort.trim(),
          ip_address: form.destIp.trim(),
          toPort: form.destPort.trim(),
          protocol: form.protocol,
          comment: form.comment.trim(),
        }),
        "端口映射已添加",
      );
      setEnabled(true);
      setForm({ sourcePort: "", destIp: "", destPort: "", protocol: "TCP", comment: "" });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setLoading(false);
    }
  }

  async function deleteRule(index: number) {
    if (
      !(await confirm({
        title: "删除端口映射？",
        description: `将删除索引 #${index}。`,
        confirmLabel: "删除",
        destructive: true,
      }))
    )
      return;
    setLoading(true);
    try {
      await submitDevice(
        postApi({ goformId: "DEL_PORT_MAP", delete_id: `${index};` }),
        "映射已删除",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Port map"
        title="端口映射"
        description="配置源端口到内网主机目标端口的映射规则。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-3 rounded-full border border-border bg-card px-3 py-1.5">
              <span className="text-xs font-medium">映射开关</span>
              <Switch
                label="启用端口映射"
                checked={enabled}
                disabled={loading}
                onCheckedChange={toggleEnabled}
              />
            </div>
            <BackToFirewall />
          </div>
        }
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>可将外部访问的指定源端口映射到局域网主机的不同目标端口。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="添加映射" description="创建新的虚拟服务器端口映射" loading={loading}>
          <form onSubmit={addRule} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="源端口" htmlFor="pm-source-port">
                <Input
                  id="pm-source-port"
                  inputMode="numeric"
                  value={form.sourcePort}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, sourcePort: event.target.value }))
                  }
                  placeholder="1–65535"
                />
              </FormField>
              <FormField label="目标端口" htmlFor="pm-dest-port">
                <Input
                  id="pm-dest-port"
                  inputMode="numeric"
                  value={form.destPort}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, destPort: event.target.value }))
                  }
                  placeholder="1–65535"
                />
              </FormField>
              <FormField label="协议" htmlFor="pm-protocol">
                <NativeSelectWrap>
                  <Select
                    id="pm-protocol"
                    value={form.protocol}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, protocol: event.target.value }))
                    }
                  >
                    <option value="TCP">TCP</option>
                    <option value="UDP">UDP</option>
                    <option value="TCP&UDP">TCP & UDP</option>
                  </Select>
                </NativeSelectWrap>
              </FormField>
            </div>
            <FormField label="目标 IP" htmlFor="pm-dest-ip">
              <Input
                id="pm-dest-ip"
                value={form.destIp}
                onChange={(event) => setForm((value) => ({ ...value, destIp: event.target.value }))}
                placeholder="192.168.0.100"
              />
            </FormField>
            <FormField label="备注" htmlFor="pm-comment">
              <Input
                id="pm-comment"
                value={form.comment}
                onChange={(event) =>
                  setForm((value) => ({ ...value, comment: event.target.value }))
                }
                placeholder="可选"
              />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Plus />
                添加映射
              </Button>
            </div>
          </form>
        </SettingsCard>
        <SettingsCard title="现有映射" description={`共 ${rules.length} 条`} loading={loading}>
          {rules.length ? (
            <div className="space-y-2">
              {rules.map((rule) => (
                <div
                  key={rule.index}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <Badge variant="secondary">#{rule.index}</Badge>
                    <p className="mt-1.5 break-all font-mono text-xs text-muted-foreground">
                      {rule.raw}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-destructive"
                    onClick={() => deleteRule(rule.index)}
                    aria-label={`删除端口映射 #${rule.index}`}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="暂无映射" description="添加后显示在这里。" />
          )}
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** UPnP */
export function UpnpPage() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    getValues(["upnpEnabled"], true)
      .then((data) => setEnabled(data.upnpEnabled === "1"))
      .catch((error) => toast.error(error instanceof Error ? error.message : "读取失败"))
      .finally(() => setLoading(false));
  }, []);

  async function save(next: boolean) {
    setEnabled(next);
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "UPNP_SETTING",
          upnp_setting_option: next ? "1" : "0",
        }),
        next ? "UPnP 已启用" : "UPnP 已关闭",
      );
    } catch (error) {
      setEnabled(!next);
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="UPnP"
        title="UPnP 设置"
        description="允许兼容应用自动创建端口映射。"
        actions={<BackToFirewall />}
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>UPnP 方便但会扩大攻击面，仅在可信局域网环境建议开启。</p>
          </HelpCard>
        }
      >
        <SettingsCard
          title="UPnP 服务"
          description="控制局域网设备自动端口映射能力"
          loading={loading}
        >
          <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">启用 UPnP</p>
              <p className="mt-1 text-xs text-muted-foreground">
                开启后支持 UPnP 的应用可自动向网关申请映射端口
              </p>
            </div>
            <Switch label="启用 UPnP" checked={enabled} disabled={loading} onCheckedChange={save} />
          </div>
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** DMZ */
export function DmzPage() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [ip, setIp] = useState("");

  useEffect(() => {
    getValues(["DMZEnable", "DMZIPAddress"], true)
      .then((data) => {
        setEnabled(data.DMZEnable === "1");
        setIp(data.DMZIPAddress || "");
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "读取失败"))
      .finally(() => setLoading(false));
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (enabled && !isIpv4(ip.trim())) {
      toast.error("启用 DMZ 时需填写有效 IP");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "DMZ_SETTING",
          DMZEnabled: enabled ? "1" : "0",
          ...(enabled ? { DMZIPAddress: ip.trim() } : {}),
        }),
        "DMZ 设置已保存",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="DMZ"
        title="DMZ 设置"
        description="将一台内网主机置于非军事区，暴露全部端口。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning">高风险</Badge>
            <BackToFirewall />
          </div>
        }
      />
      <SettingsLayout
        aside={
          <HelpCard title="安全提示">
            <p>DMZ 主机几乎不受防火墙保护，仅用于临时联调。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="DMZ 主机" description="指定暴露到公网侧的局域网设备" loading={loading}>
          <form onSubmit={submit} className="grid gap-5">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">启用 DMZ</p>
                <p className="mt-1 text-xs text-muted-foreground">将未匹配规则的入站流量全部转发</p>
              </div>
              <Switch
                label="启用 DMZ"
                checked={enabled}
                disabled={loading}
                onCheckedChange={setEnabled}
              />
            </div>
            <FormField label="DMZ IP 地址" htmlFor="dmz-ip">
              <Input
                id="dmz-ip"
                value={ip}
                disabled={!enabled}
                onChange={(event) => setIp(event.target.value)}
                placeholder="192.168.0.50"
              />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Save />
                保存 DMZ
              </Button>
            </div>
          </form>
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** 速率限制 */
export function RateLimitPage() {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [rules, setRules] = useState<NamedRule[]>([]);
  const [form, setForm] = useState({
    ip: "",
    download: "",
    upload: "",
    comment: "",
  });
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fields = [
        "RateLimitEnable",
        ...Array.from({ length: 10 }, (_, index) => `RateLimitRules_${index}`),
      ];
      const data = await getValues(fields, true);
      setEnabled(data.RateLimitEnable === "1");
      setRules(collectRules(data, "RateLimitRules_"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleEnabled(next: boolean) {
    setEnabled(next);
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ADD_RATE_LIMIT",
          RateLimitEnable: next ? "1" : "0",
        }),
        next ? "速率限制已启用" : "速率限制已关闭",
      );
      await load();
    } catch (error) {
      setEnabled(!next);
      toast.error(error instanceof Error ? error.message : "设置失败");
    } finally {
      setLoading(false);
    }
  }

  async function addRule(event: React.FormEvent) {
    event.preventDefault();
    if (!isIpv4(form.ip.trim())) {
      toast.error("请输入有效 IP");
      return;
    }
    const down = form.download.trim();
    const up = form.upload.trim();
    if ((!down && !up) || (down && !/^\d+$/.test(down)) || (up && !/^\d+$/.test(up))) {
      toast.error("请填写有效的下载或上传限速值（整数 KB/s）");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ADD_RATE_LIMIT",
          RateLimitEnable: "1",
          ip_address: form.ip.trim(),
          download_speed: down || "0",
          upload_speed: up || "0",
          comment: form.comment.trim(),
        }),
        "限速规则已添加",
      );
      setEnabled(true);
      setForm({ ip: "", download: "", upload: "", comment: "" });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setLoading(false);
    }
  }

  async function deleteRule(index: number) {
    if (
      !(await confirm({
        title: "删除限速规则？",
        description: `将删除索引 #${index}。`,
        confirmLabel: "删除",
        destructive: true,
      }))
    )
      return;
    setLoading(true);
    try {
      await submitDevice(
        postApi({ goformId: "DEL_RATE_LIMIT", delete_id: `${index};` }),
        "规则已删除",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Rate limit"
        title="速率限制"
        description="限制指定内网 IP 的下载与上传速度。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-3 rounded-full border border-border bg-card px-3 py-1.5">
              <span className="text-xs font-medium">限速开关</span>
              <Switch
                label="启用速率限制"
                checked={enabled}
                disabled={loading}
                onCheckedChange={toggleEnabled}
              />
            </div>
            <BackToFirewall />
          </div>
        }
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>速度单位以设备固件为准，常见为 KB/s；0 表示不限制该方向。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="添加限速" description="按设备 IP 限制上下行带宽" loading={loading}>
          <form onSubmit={addRule} className="grid gap-4">
            <FormField label="IP 地址" htmlFor="rl-ip">
              <Input
                id="rl-ip"
                value={form.ip}
                onChange={(event) => setForm((value) => ({ ...value, ip: event.target.value }))}
                placeholder="192.168.0.100"
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="下载速度（KB/s）" htmlFor="rl-down">
                <Input
                  id="rl-down"
                  inputMode="numeric"
                  value={form.download}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, download: event.target.value }))
                  }
                  placeholder="例如 512"
                />
              </FormField>
              <FormField label="上传速度（KB/s）" htmlFor="rl-up">
                <Input
                  id="rl-up"
                  inputMode="numeric"
                  value={form.upload}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, upload: event.target.value }))
                  }
                  placeholder="例如 256"
                />
              </FormField>
            </div>
            <FormField label="备注" htmlFor="rl-comment">
              <Input
                id="rl-comment"
                value={form.comment}
                onChange={(event) =>
                  setForm((value) => ({ ...value, comment: event.target.value }))
                }
                placeholder="可选"
              />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" loading={loading}>
                <Plus />
                添加规则
              </Button>
            </div>
          </form>
        </SettingsCard>
        <SettingsCard title="现有规则" description={`共 ${rules.length} 条`} loading={loading}>
          {rules.length ? (
            <div className="space-y-2">
              {rules.map((rule) => (
                <div
                  key={rule.index}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <Badge variant="secondary">#{rule.index}</Badge>
                    <p className="mt-1.5 break-all font-mono text-xs text-muted-foreground">
                      {rule.raw}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-destructive"
                    onClick={() => deleteRule(rule.index)}
                    aria-label={`删除限速规则 #${rule.index}`}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="暂无限速规则" description="添加后显示在这里。" />
          )}
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

/** URL 过滤 */
export function UrlFilterPage() {
  const [loading, setLoading] = useState(true);
  const [rules, setRules] = useState<Array<{ index: number; url: string }>>([]);
  const [url, setUrl] = useState("");
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getApi("cmd=websURLFilters", true);
      const raw = data.websURLFilters || "";
      setRules(
        raw
          ? raw
              .split(";")
              .map((item, index) => ({ index, url: item.trim() }))
              .filter((item) => Boolean(item.url))
          : [],
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function addRule(event: React.FormEvent) {
    event.preventDefault();
    if (!url.trim()) {
      toast.error("请输入 URL 或关键字");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "URL_FILTER_ADD",
          addURLFilter: url.trim(),
        }),
        "URL 过滤已添加",
      );
      setUrl("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setLoading(false);
    }
  }

  async function deleteRule(index: number) {
    if (
      !(await confirm({
        title: "删除 URL 规则？",
        description: `将删除索引 #${index}。`,
        confirmLabel: "删除",
        destructive: true,
      }))
    )
      return;
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "URL_FILTER_DELETE",
          url_filter_delete_id: `${index};`,
        }),
        "规则已删除",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="URL filter"
        title="URL 过滤"
        description="按网址或关键字拦截客户端访问。"
        actions={<BackToFirewall />}
      />
      <SettingsLayout
        aside={
          <HelpCard>
            <p>部分固件按关键字匹配，不一定需要完整 URL。</p>
          </HelpCard>
        }
      >
        <SettingsCard title="添加 URL" description="按域名或关键词屏蔽网页访问" loading={loading}>
          <form onSubmit={addRule} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input
              aria-label="输入需要过滤的 URL 或关键字"
              className="min-w-0 flex-1"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="example.com 或关键字"
            />
            <Button type="submit" loading={loading}>
              <Plus />
              添加
            </Button>
          </form>
        </SettingsCard>
        <SettingsCard title="过滤列表" description={`共 ${rules.length} 条`} loading={loading}>
          {rules.length ? (
            <div className="space-y-2">
              {rules.map((rule) => (
                <div
                  key={rule.index}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="secondary">#{rule.index}</Badge>
                    <p className="truncate text-sm">{rule.url}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-destructive"
                    onClick={() => deleteRule(rule.index)}
                    aria-label={`删除 URL 规则 ${rule.url}`}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="暂无 URL 规则" description="添加后显示在这里。" />
          )}
        </SettingsCard>
      </SettingsLayout>
    </div>
  );
}

const WEEK_DAYS = [
  { day: 0, short: "日", label: "周日" },
  { day: 1, short: "一", label: "周一" },
  { day: 2, short: "二", label: "周二" },
  { day: 3, short: "三", label: "周三" },
  { day: 4, short: "四", label: "周四" },
  { day: 5, short: "五", label: "周五" },
  { day: 6, short: "六", label: "周六" },
];

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function parseTimeLimited(raw?: string): Set<string> {
  const slots = new Set<string>();
  if (!raw) return slots;
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const plusIndex = trimmed.indexOf("+");
    if (plusIndex <= 0) continue;
    const day = Number.parseInt(trimmed.slice(0, plusIndex), 10);
    if (Number.isNaN(day) || day < 0 || day > 6) continue;
    const hourParts = trimmed.slice(plusIndex + 1).split(",");
    for (const h of hourParts) {
      const hour = Number.parseInt(h.trim(), 10);
      if (!Number.isNaN(hour) && hour >= 0 && hour <= 23) {
        slots.add(`${day}-${hour}`);
      }
    }
  }
  return slots;
}

function serializeTimeLimited(slots: Set<string>): string {
  const dayLines: string[] = [];
  for (const { day } of WEEK_DAYS) {
    const hours = HOURS.filter((hour) => slots.has(`${day}-${hour}`));
    if (hours.length) {
      dayLines.push(`${day}+${hours.join(",")}`);
    }
  }
  return dayLines.join(";");
}

/** 家长控制 */
export function ParentalControlPage() {
  const [loading, setLoading] = useState(true);
  const [mac, setMac] = useState("");
  const [devices, setDevices] = useState<
    Array<{ mac: string; hostname?: string; deviceName?: string }>
  >([]);
  const [siteName, setSiteName] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [sites, setSites] = useState<Array<{ id?: string; name?: string; site?: string }>>([]);
  const [blockedSlots, setBlockedSlots] = useState<Set<string>>(() => new Set());
  const [activeDay, setActiveDay] = useState(1);
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [child, white, timeData] = await Promise.all([
        getApi("cmd=childGroupList", true).catch(() => ({}) as Record<string, unknown>),
        getApi("cmd=site_white_list", true).catch(() => ({}) as Record<string, unknown>),
        getApi("cmd=time_limited", true).catch(() => ({}) as Record<string, string>),
      ]);
      const deviceList =
        (child.childGroupList as
          | Array<{ mac: string; hostname?: string; deviceName?: string }>
          | undefined) ||
        (child.child_group_list as
          | Array<{ mac: string; hostname?: string; deviceName?: string }>
          | undefined) ||
        (child.devices as
          | Array<{ mac: string; hostname?: string; deviceName?: string }>
          | undefined) ||
        [];
      setDevices(Array.isArray(deviceList) ? deviceList : []);
      const siteList =
        (white.site_white_list as
          | Array<{ id?: string; name?: string; site?: string }>
          | undefined) ||
        (white.siteList as Array<{ id?: string; name?: string; site?: string }> | undefined) ||
        [];
      setSites(Array.isArray(siteList) ? siteList : []);
      setBlockedSlots(
        parseTimeLimited(typeof timeData.time_limited === "string" ? timeData.time_limited : ""),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totalBlockedHours = useMemo(() => blockedSlots.size, [blockedSlots]);

  function toggleSlot(day: number, hour: number) {
    setBlockedSlots((prev) => {
      const next = new Set(prev);
      const key = `${day}-${hour}`;
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleDayAll(day: number) {
    setBlockedSlots((prev) => {
      const next = new Set(prev);
      const allSelected = HOURS.every((h) => next.has(`${day}-${h}`));
      for (const hour of HOURS) {
        if (allSelected) next.delete(`${day}-${hour}`);
        else next.add(`${day}-${hour}`);
      }
      return next;
    });
  }

  function applyNightPreset() {
    const next = new Set<string>();
    const nightHours = [22, 23, 0, 1, 2, 3, 4, 5, 6];
    for (const { day } of WEEK_DAYS) {
      for (const hour of nightHours) {
        next.add(`${day}-${hour}`);
      }
    }
    setBlockedSlots(next);
  }

  async function saveTimeSchedule() {
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "SAVE_TIME_LIMITED",
          time_limited: serializeTimeLimited(blockedSlots),
        }),
        "上网时间限制已保存",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setLoading(false);
    }
  }

  async function addDevice(event: React.FormEvent) {
    event.preventDefault();
    const value = mac.trim().toUpperCase();
    if (!isMacAddress(value)) {
      toast.error("请输入有效 MAC 地址");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(postApi({ goformId: "ADD_DEVICE", mac: value }), "已加入儿童组");
      setMac("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setLoading(false);
    }
  }

  async function removeDevice(deviceMac: string) {
    if (
      !(await confirm({
        title: "移出儿童组？",
        description: `将移除 ${deviceMac}。`,
        confirmLabel: "移除",
        destructive: true,
      }))
    )
      return;
    setLoading(true);
    try {
      await submitDevice(postApi({ goformId: "DEL_DEVICE", mac: deviceMac }), "已移出儿童组");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移除失败");
    } finally {
      setLoading(false);
    }
  }

  async function addSite(event: React.FormEvent) {
    event.preventDefault();
    if (!siteUrl.trim()) {
      toast.error("请填写站点");
      return;
    }
    setLoading(true);
    try {
      await submitDevice(
        postApi({
          goformId: "ADD_WHITE_SITE",
          name: siteName.trim() || siteUrl.trim(),
          site: siteUrl.trim(),
        }),
        "白名单站点已添加",
      );
      setSiteName("");
      setSiteUrl("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
    } finally {
      setLoading(false);
    }
  }

  async function removeSite(site: { id?: string; name?: string; site?: string }) {
    if (!site.id) return;
    if (
      !(await confirm({
        title: "删除白名单站点？",
        description: `将从儿童组白名单中移除“${site.name || site.site || site.id}”。`,
        confirmLabel: "删除",
        destructive: true,
      }))
    )
      return;
    setLoading(true);
    try {
      await submitDevice(
        postApi({ goformId: "REMOVE_WHITE_SITE", ids: site.id }),
        "白名单站点已删除",
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Parental control"
        title="家长控制"
        description="管理儿童组设备、每周禁用上网时段与允许访问的白名单站点。"
        actions={<BackToFirewall />}
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <SettingsCard
          title="儿童组设备"
          description="配置受家长控制策略约束的终端"
          loading={loading}
        >
          <form
            onSubmit={addDevice}
            className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <Input
              aria-label="添加儿童组设备 MAC"
              className="min-w-0 flex-1 font-mono"
              value={mac}
              onChange={(event) => setMac(event.target.value)}
              placeholder="AA:BB:CC:DD:EE:FF"
            />
            <Button type="submit" loading={loading}>
              <Plus />
              加入
            </Button>
          </form>
          {devices.length ? (
            <div className="space-y-2">
              {devices.map((device) => (
                <div
                  key={device.mac}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {device.hostname || device.deviceName || "未命名设备"}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">{device.mac}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-destructive"
                    onClick={() => removeDevice(device.mac)}
                    aria-label={`移除设备 ${device.mac}`}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="儿童组为空" description="输入 MAC 将设备加入儿童组。" />
          )}
        </SettingsCard>

        <SettingsCard
          title="站点白名单"
          description="儿童组设备仅允许访问以下站点"
          loading={loading}
        >
          <form onSubmit={addSite} className="mb-5 grid gap-3">
            <FormField label="名称" htmlFor="pc-site-name">
              <Input
                id="pc-site-name"
                value={siteName}
                onChange={(event) => setSiteName(event.target.value)}
                placeholder="可选"
              />
            </FormField>
            <FormField label="站点" htmlFor="pc-site-url">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  id="pc-site-url"
                  className="min-w-0 flex-1"
                  value={siteUrl}
                  onChange={(event) => setSiteUrl(event.target.value)}
                  placeholder="www.example.com"
                />
                <Button type="submit" loading={loading}>
                  <Link2 />
                  添加
                </Button>
              </div>
            </FormField>
          </form>
          {sites.length ? (
            <div className="space-y-2">
              {sites.map((site, index) => (
                <div
                  key={site.id || `${site.site}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{site.name || site.site}</p>
                    <p className="truncate text-xs text-muted-foreground">{site.site}</p>
                  </div>
                  {site.id ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0 text-destructive"
                      onClick={() => removeSite(site)}
                      aria-label={`删除站点 ${site.name || site.site}`}
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="白名单为空" description="可为儿童组添加允许访问的站点。" />
          )}
        </SettingsCard>
      </div>

      <SettingsCard
        title="每周禁网时段（7×24 小时）"
        description={`已勾选 ${totalBlockedHours} 个小时段为禁止上网时间，其余时段正常放行`}
        loading={loading}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={applyNightPreset}>
                <Clock />
                每日夜间 22:00–06:59 禁网
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setBlockedSlots(new Set())}
              >
                清空全部限制
              </Button>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-sm bg-destructive/80" />
                禁止上网
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-sm border border-border bg-muted/40" />
                允许上网
              </span>
            </div>
          </div>

          {/* 移动端：按天切换 + 24 个大触控块 */}
          <div className="space-y-3 md:hidden">
            <div className="grid grid-cols-7 gap-1">
              {WEEK_DAYS.map(({ day, short }) => {
                const count = HOURS.filter((h) => blockedSlots.has(`${day}-${h}`)).length;
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={activeDay === day}
                    onClick={() => setActiveDay(day)}
                    className={cn(
                      "flex flex-col items-center justify-center rounded-xl border py-2 text-xs transition",
                      activeDay === day
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background/70 text-foreground",
                    )}
                  >
                    <span className="font-medium">{short}</span>
                    <span className="mt-0.5 text-[10px] opacity-80">{count}h</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{WEEK_DAYS.find((d) => d.day === activeDay)?.label}（点击小时块切换禁网）</span>
              <button
                type="button"
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => toggleDayAll(activeDay)}
              >
                全选 / 反选当天
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {HOURS.map((hour) => {
                const blocked = blockedSlots.has(`${activeDay}-${hour}`);
                return (
                  <button
                    key={hour}
                    type="button"
                    aria-pressed={blocked}
                    aria-label={`${WEEK_DAYS.find((d) => d.day === activeDay)?.label} ${String(hour).padStart(2, "0")}:00 ${blocked ? "禁止上网" : "允许上网"}`}
                    onClick={() => toggleSlot(activeDay, hour)}
                    className={cn(
                      "h-10 rounded-lg border font-mono text-xs transition",
                      blocked
                        ? "border-destructive/60 bg-destructive/15 font-semibold text-destructive"
                        : "border-border bg-background/60 text-muted-foreground hover:border-primary/40",
                    )}
                  >
                    {String(hour).padStart(2, "0")}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 桌面端：7×24 完整矩阵 */}
          <div className="hidden overflow-x-auto md:block">
            <div className="min-w-[680px] space-y-1.5">
              <div className="grid grid-cols-[56px_repeat(24,minmax(0,1fr))] items-center gap-1 text-center font-mono text-[11px] text-muted-foreground">
                <span />
                {HOURS.map((hour) => (
                  <span key={hour}>{String(hour).padStart(2, "0")}</span>
                ))}
              </div>
              {WEEK_DAYS.map(({ day, label }) => (
                <div
                  key={day}
                  className="grid grid-cols-[56px_repeat(24,minmax(0,1fr))] items-center gap-1"
                >
                  <button
                    type="button"
                    onClick={() => toggleDayAll(day)}
                    className="h-8 rounded-md px-1 text-left text-xs font-medium text-foreground transition hover:bg-muted"
                    title="点击整天全选或清空"
                  >
                    {label}
                  </button>
                  {HOURS.map((hour) => {
                    const blocked = blockedSlots.has(`${day}-${hour}`);
                    return (
                      <button
                        key={hour}
                        type="button"
                        aria-pressed={blocked}
                        aria-label={`${label} ${String(hour).padStart(2, "0")}:00`}
                        onClick={() => toggleSlot(day, hour)}
                        className={cn(
                          "h-8 rounded-md border transition",
                          blocked
                            ? "border-destructive/50 bg-destructive/80 hover:bg-destructive"
                            : "border-border bg-muted/35 hover:border-primary/40 hover:bg-primary/10",
                        )}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={saveTimeSchedule} loading={loading}>
              <Save />
              保存时间限制
            </Button>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}
