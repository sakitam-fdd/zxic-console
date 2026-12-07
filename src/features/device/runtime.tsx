import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  checkSession,
  configureDeviceApi,
  getLanClients,
  getMessages,
  getResideBand,
  getValues,
  getWifiClients,
  INFO_FIELDS,
  loadDeviceCapabilities,
  loadServerConfig,
  NETWORK_FIELDS,
} from "@/features/device/api";
import { useDeviceStore } from "@/features/device/store";
import type { DeviceCapabilities } from "@/features/device/types";

const SIGNAL_FIELDS = [
  "network_type",
  "sub_network_type",
  "rssi",
  "rscp",
  "lte_rsrp",
  "detail_cell_rsrq",
  "detail_cell_rssi",
  "detail_cell_pci",
  "detail_cell_sinr",
  "detail_cell_id",
  "wan_ipaddr",
  "ipv6_wan_ipaddr",
  "simcard_roam",
];

let refreshHandler: (() => Promise<void>) | null = null;

export function refreshDeviceNow() {
  return refreshHandler?.() ?? Promise.resolve();
}

function mapCapabilities(data: Record<string, string>): DeviceCapabilities {
  return {
    ussd: data.ussd_enable === "1",
    vpn: data.vpn_enable === "1",
    tr069: data.tr069_func_enable === "1",
    bandSelect:
      data.band_select_enable === "1" ||
      data.cstm_webui_bandselect === "1" ||
      data.cstm_webui_bandselect === "2",
    dnsManual: data.dns_manual_func_enable === "1" || data.dns_manual_func_enable === "2",
    imei:
      data.cstm_webui_imei === "1" ||
      data.cstm_webui_imei === "2" ||
      (Boolean(data.cstm_webui_imei) && data.cstm_webui_imei !== "0"),
    phonebook: data.need_support_pb !== "no",
  };
}

export function DeviceRuntime() {
  const authStatus = useDeviceStore((state) => state.authStatus);
  const setAuthStatus = useDeviceStore((state) => state.setAuthStatus);
  const setPasswordChanged = useDeviceStore((state) => state.setPasswordChanged);
  const setConfig = useDeviceStore((state) => state.setConfig);
  const setCapabilities = useDeviceStore((state) => state.setCapabilities);
  const updateNetwork = useDeviceStore((state) => state.updateNetwork);
  const updateInfo = useDeviceStore((state) => state.updateInfo);
  const updateSignal = useDeviceStore((state) => state.updateSignal);
  const updateClients = useDeviceStore((state) => state.updateClients);
  const updateMessages = useDeviceStore((state) => state.updateMessages);
  const setPolling = useDeviceStore((state) => state.setPolling);
  const didWarn = useRef(false);
  const infoLoaded = useRef(false);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const config = await loadServerConfig();
        if (!active) return;
        configureDeviceApi(config);
        setConfig(config);
        const session = await checkSession();
        if (!active) return;
        setAuthStatus(session.loginfo === "ok" ? "authenticated" : "anonymous");
        if (session.loginfo === "ok") {
          setPasswordChanged(session.psw_changed !== "0");
        }
      } catch {
        if (active) setAuthStatus("anonymous");
      }
    }
    void bootstrap();
    return () => {
      active = false;
      infoLoaded.current = false;
    };
  }, [setAuthStatus, setConfig, setPasswordChanged]);

  const poll = useCallback(async () => {
    if (useDeviceStore.getState().polling) return;
    setPolling(true);
    try {
      const network = await getValues(NETWORK_FIELDS, true);
      if (network.loginfo && network.loginfo !== "ok") {
        useDeviceStore.getState().reset();
        infoLoaded.current = false;
        if (!didWarn.current) {
          toast.warning("设备会话已失效，请重新登录");
          didWarn.current = true;
        }
        return;
      }
      updateNetwork(network);

      const [
        signalResult,
        bandResult,
        lanResult,
        wifiResult,
        messagesResult,
        infoResult,
        capsResult,
      ] = await Promise.allSettled([
        getValues(SIGNAL_FIELDS, true),
        getResideBand(),
        getLanClients(),
        getWifiClients(),
        getMessages(),
        infoLoaded.current ? Promise.resolve(null) : getValues(INFO_FIELDS, true),
        loadDeviceCapabilities(),
      ]);

      const nextSignal = {
        ...(signalResult.status === "fulfilled" ? signalResult.value : {}),
        ...(bandResult.status === "fulfilled"
          ? { reside_band: bandResult.value.result || "" }
          : {}),
      };
      if (Object.keys(nextSignal).length > 0) {
        updateSignal(nextSignal);
      }
      const current = useDeviceStore.getState().snapshot;
      updateClients(
        lanResult.status === "fulfilled" ? lanResult.value : current.lanClients,
        wifiResult.status === "fulfilled" ? wifiResult.value : current.wifiClients,
      );
      if (messagesResult.status === "fulfilled") updateMessages(messagesResult.value);
      if (infoResult.status === "fulfilled" && infoResult.value) {
        infoLoaded.current = true;
        updateInfo(infoResult.value);
      }
      if (capsResult.status === "fulfilled") {
        setCapabilities(mapCapabilities(capsResult.value));
      }
      didWarn.current = false;
    } catch (error) {
      if (!didWarn.current) {
        toast.error(error instanceof Error ? error.message : "无法读取设备状态");
        didWarn.current = true;
      }
    } finally {
      setPolling(false);
    }
  }, [
    setCapabilities,
    setPolling,
    updateClients,
    updateInfo,
    updateMessages,
    updateNetwork,
    updateSignal,
  ]);

  useEffect(() => {
    refreshHandler = poll;
    return () => {
      if (refreshHandler === poll) refreshHandler = null;
    };
  }, [poll]);

  useEffect(() => {
    const store = useDeviceStore.getState();
    store.setFactorySession(false);
    if (authStatus !== "authenticated") return;
    let active = true;
    // The stock UI compares the current session with the factory account.
    void getValues(["current_Password", "root_Password"], true).then(
      ({ current_Password, root_Password }) => {
        if (active)
          store.setFactorySession(Boolean(root_Password && current_Password === root_Password));
      },
      () => undefined,
    );
    void poll();
    const timer = window.setInterval(poll, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authStatus, poll]);

  return null;
}

export function refreshDeviceInfo() {
  return getValues(INFO_FIELDS, true).then((info) => {
    useDeviceStore.getState().updateInfo(info);
    return info;
  });
}
