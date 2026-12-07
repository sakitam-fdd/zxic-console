import fixture from "@/features/device/mock/fixture.json";
import type { DeviceRecord } from "@/features/device/types";
import { asciiToHex, safeAtob } from "@/lib/utils";

type MockValue = string | number | boolean | null | MockValue[] | { [key: string]: MockValue };
type MockState = Record<string, MockValue>;
type PostDefaults = Record<string, DeviceRecord>;

interface MockSdEntry {
  fileName: string;
  attribute: "document" | "file";
  size: number;
  lastUpdateTime: number;
}

const state: MockState = { ...(fixture.fields as MockState) };

const defaults: MockState = {
  apn_index: "0",
  apn_num_preset: "1",
  APN_configtmp0:
    state.APN_config0 || "Default($)Default($)manual($)($)($)($)($)IP($)auto($)($)auto($)($)",
  ipv6_APN_configtmp0:
    state.ipv6_APN_config0 ||
    state.APN_config0 ||
    "Default($)Default($)manual($)($)($)($)($)IP($)auto($)($)auto($)($)",
  wifi_profile_num: "0",
  scan_finish: "1",
  need_support_pb: "1",
  upnpEnabled: "0",
  ConnectionMode: "auto_dial",
  dial_mode: "auto_dial",
  roam_setting_option: "off",
  detail_cell_rsrp: "-89",
  detail_cell_earfcn: "1850",
  psw_changed: "1",
  psw_fail_num_str: "5",
  login_lock_time: "0",
  sdcard_mode_option: "1",
  sd_card_state: "1",
  HTTP_SHARE_STATUS: "Enabled",
  HTTP_SHARE_WR_AUTH: "readWrite",
  HTTP_SHARE_FILE: "/mmc2/",
  time_limited: "0+22,23;1+22,23",
  fota_new_version_state: "no_new_version",
  fota_current_upgrade_state: "idle",
  fota_pkg_total_size: "0",
  fota_dl_pkg_size: "0",
  fota_version_name: "",
  fota_version_file_size: "",
  fota_upgrade_result: "0",
  lock_network_status: "0",
  unlock_nck_time: "5",
  WIFI_MAC_FILTER_MODE: "0",
  WIFI_MAC_FILTER_WHITE_LIST: "",
  WIFI_MAC_FILTER_BLACK_LIST: "",
  sms_para_sca: "+8613800100500",
  sms_para_mem_store: "1",
  set_band_list: "LTEB1,LTEB3,LTEB8",
};

for (const [key, value] of Object.entries(defaults)) {
  if (!(key in state) || state[key] === "") {
    state[key] = value;
  }
}

const postDefaults = fixture.postDefaults as PostDefaults;

let authenticated = false;
let cellLock = "0,65535,65535";
let ussdLastText = asciiToHex("当前话费余额：88.50 元，本月剩余通用流量 18.2 GB。");
let smsMessages: Array<Record<string, string>> = [
  {
    id: "1",
    number: "10086",
    content: asciiToHex("尊敬的客户，欢迎使用 4G/5G 移动宽带服务。"),
    date: "26;12;01;10;15;00;+8",
    tag: "0",
    mem_store: "1",
    draft_group_id: "",
  },
];
let pbmContacts: Array<Record<string, string>> = Array.isArray(state.pbm_data)
  ? (state.pbm_data as Array<Record<string, string>>)
  : [];
let childGroupList: Array<{ mac: string; hostname?: string }> = [];
let whiteSiteList: Array<{ id: string; name: string; site: string }> = [];

const sdTree: Record<string, MockSdEntry[]> = {
  "/mmc2": [
    {
      fileName: "Share",
      attribute: "document",
      size: 0,
      lastUpdateTime: Math.floor(Date.now() / 1000) - 86400,
    },
    {
      fileName: "release-notes.txt",
      attribute: "file",
      size: 4096,
      lastUpdateTime: Math.floor(Date.now() / 1000) - 3600,
    },
  ],
  "/mmc2/Share": [
    {
      fileName: "welcome.txt",
      attribute: "file",
      size: 1024,
      lastUpdateTime: Math.floor(Date.now() / 1000) - 1800,
    },
  ],
};

function normalizeSdPath(path: string) {
  const cleaned = path.replace(/\/+/g, "/").replace(/\/+$/, "");
  return cleaned || "/mmc2";
}

function splitSdParent(fullPath: string) {
  const normalized = normalizeSdPath(fullPath);
  const idx = normalized.lastIndexOf("/");
  if (idx <= 0) return { parent: "/mmc2", name: normalized.replace(/^\//, "") };
  return {
    parent: normalized.slice(0, idx) || "/mmc2",
    name: normalized.slice(idx + 1),
  };
}

function delay(ms = 80) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickFields(cmds: string[]): DeviceRecord {
  const result: Record<string, MockValue> = {};
  for (const cmd of cmds) {
    if (!cmd) continue;
    if (cmd in state) {
      result[cmd] = state[cmd];
    }
  }
  if (cmds.includes("loginfo")) {
    result.loginfo = authenticated ? "ok" : String(state.loginfo || "");
  }
  return result as unknown as DeviceRecord;
}

function parseGetQuery(query: string) {
  const params = new URLSearchParams(query);
  const cmd = params.get("cmd") || "";
  const cmds = cmd
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return { cmds, params };
}

export function isMockEnabled() {
  return import.meta.env.PUBLIC_MOCK === "true";
}

export async function mockGetApi(query: string): Promise<DeviceRecord> {
  await delay();
  const { cmds } = parseGetQuery(query);
  if (!cmds.length) return { ...(state as unknown as DeviceRecord) };

  if (cmds.length === 1) {
    const single = cmds[0];
    if (single === "GET_RESIDE_BAND") {
      return { result: "LTE BAND 3" };
    }
    if (single === "get_support_band") {
      return {
        LTEB1: "1",
        LTEB3: "1",
        LTEB5: "1",
        LTEB8: "1",
        LTEB38: "1",
        LTEB40: "1",
        LTEB41: "1",
        WB1: "1",
        WB8: "1",
      };
    }
    if (single === "set_band_list") {
      return { set_band_list: String(state.set_band_list || "LTEB1,LTEB3,LTEB8") };
    }
    if (single === "sms_data_info") {
      return { messages: smsMessages } as unknown as DeviceRecord;
    }
    if (single === "sms_capacity_info") {
      return {
        sms_nv_total: String(state.sms_nv_total || "100"),
        sms_sim_total: String(state.sms_sim_total || "40"),
        sms_nv_rev_total: String(smsMessages.filter((m) => m.tag === "0").length),
        sms_nv_send_total: String(smsMessages.filter((m) => m.tag === "2").length),
        sms_nv_draftbox_total: String(smsMessages.filter((m) => m.tag === "4").length),
        sms_sim_rev_total: "0",
        sms_sim_send_total: "0",
        sms_sim_draftbox_total: "0",
      };
    }
    if (single === "sms_parameter_info") {
      return {
        sms_para_sca: String(state.sms_para_sca || "+8613800100500"),
        sms_para_mem_store: String(state.sms_para_mem_store || "1"),
      };
    }
    if (single === "sms_cmd_status_info") {
      return { sms_cmd_status_result: "3" };
    }
    if (single === "ussd_write_flag") {
      return { ussd_write_flag: "16" };
    }
    if (single === "ussd_data_info") {
      return { ussd_data: ussdLastText, ussd_action: "0" };
    }
    if (single === "pbm_write_flag") {
      return { pbm_write_flag: "0" };
    }
    if (single === "pbm_data_info") {
      return { pbm_data: pbmContacts } as unknown as DeviceRecord;
    }
    if (single === "getddns_status") {
      return { getddns_status: state.DDNS_Enable === "1" ? "1" : "0" };
    }
    if (single === "childGroupList" || single === "child_group_list") {
      return { childGroupList, child_group_list: childGroupList } as unknown as DeviceRecord;
    }
    if (single === "site_white_list") {
      return { site_white_list: whiteSiteList, siteList: whiteSiteList } as unknown as DeviceRecord;
    }
    if (single === "time_limited") {
      return { time_limited: String(state.time_limited || "") };
    }
    if (single === "HTTPSHARE_GETCARD_VALUE") {
      return state.sd_card_state === "1"
        ? { sd_card_total_size: "1048576", sd_card_avi_space: "786432" }
        : { result: "no_sdcard" };
    }
    if (single === "ConnectionMode") {
      return { ConnectionMode: String(state.ConnectionMode || "auto_dial") };
    }
  }

  return pickFields(cmds);
}

function appendRuleSlot(prefix: string, raw: string) {
  for (let i = 0; i < 10; i += 1) {
    const key = `${prefix}${i}`;
    if (!state[key]) {
      state[key] = raw;
      return;
    }
  }
}

function deleteRuleSlots(prefix: string, idsRaw: unknown) {
  const ids = String(idsRaw || "")
    .split(";")
    .filter(Boolean);
  for (const id of ids) {
    delete state[`${prefix}${id}`];
  }
}

export async function mockPostApi(data: Record<string, unknown>): Promise<DeviceRecord> {
  await delay(120);
  const goformId = String(data.goformId || "");

  if (goformId === "LOGIN") {
    const decoded = safeAtob(String(data.password || ""));
    if (decoded.length < 4) {
      const remaining = Math.max(0, Number(state.psw_fail_num_str || 5) - 1);
      state.psw_fail_num_str = String(remaining);
      if (remaining <= 0) state.login_lock_time = "300";
      return { result: "3" };
    }
    authenticated = true;
    state.loginfo = "ok";
    state.psw_fail_num_str = "5";
    state.login_lock_time = "0";
    return { ...(postDefaults.LOGIN || { result: "0" }) };
  }

  if (goformId === "LOGOUT") {
    authenticated = false;
    state.loginfo = "";
    return { ...(postDefaults.LOGOUT || { result: "success" }) };
  }

  if (goformId === "CHANGE_PASSWORD") {
    state.psw_changed = "1";
    return { ...(postDefaults.CHANGE_PASSWORD || { result: "success" }) };
  }

  if (goformId === "EXECUTE_AT_COMMAND") {
    const command = String(data.at_cmd || "").trim();
    if (command === "AT+ZLTELC?") return { result: `\r\n+ZLTELC: ${cellLock}\r\nOK\r\n` };
    const target = command.match(/^AT\+ZLTELC=([01],\d+,\d+)$/);
    if (target) {
      cellLock = target[1];
      return { result: "OK" };
    }
    if (command === "AT+CGSN")
      return { result: `\r\n${state.imei || "861234050000001"}\r\nOK\r\n` };
    if (command === "AT+CIMI")
      return { result: `\r\n${state.sim_imsi || "460001234567890"}\r\nOK\r\n` };
    if (command === "AT+CSQ") return { result: "\r\n+CSQ: 25,99\r\nOK\r\n" };
    if (command === "AT+COPS?") return { result: '\r\n+COPS: 0,0,"CHINA MOBILE",7\r\nOK\r\n' };
    if (command === "AT+CGDCONT?") {
      return { result: '\r\n+CGDCONT: 1,"IP","cmnet"\r\nOK\r\n' };
    }
    if (command === "AT+CFUN=0" || command === "AT+CFUN=1") return { result: "OK" };
    return { result: "\r\nOK\r\n" };
  }

  if (goformId === "QUICK_SETUP_EX") {
    state.SSID1 = String(data.SSID_name);
    state.HideSSID = String(data.SSID_Broadcast);
    state.AuthMode = String(data.Encryption_Mode_hid);
    state.WPAPSK1_encode = String(data.WPA_PreShared_Key);
    state.apn_mode = String(data.apn_mode);
    for (const prefix of ["", "ipv6_"]) {
      const name = `${prefix}APN_configtmp${data.index}`;
      const fields = String(state[name] || "").split("($)");
      fields[0] = String(data.profile_name || "");
      fields[1] = String(data[`${prefix}wan_apn`] || "");
      fields[4] = String(data[`${prefix}ppp_auth_mode`] || "auto");
      fields[5] = String(data[`${prefix}ppp_username`] || "");
      fields[6] = String(data[`${prefix}ppp_passtmp`] || "");
      fields[7] = String(data.pdp_type || "IP");
      state[name] = fields.join("($)");
    }
    return { result: "success" };
  }

  if (goformId === "APN_PROC_EX") {
    const idx = String(data.index ?? state.apn_index ?? "0");
    if (data.apn_mode) state.apn_mode = String(data.apn_mode);
    if (data.set_default_flag === "1") state.apn_index = idx;
    if (data.profile_name !== undefined) {
      const v4 = [
        data.profile_name,
        data.wan_apn || "",
        "",
        "",
        data.ppp_auth_mode || "auto",
        data.ppp_username || "",
        data.ppp_passtmp || "",
        data.pdp_type || "IP",
      ].join("($)");
      state[`APN_configtmp${idx}`] = v4;
      state[`APN_config${idx}`] = v4;
      const v6 = [
        data.profile_name,
        data.ipv6_wan_apn || "",
        "",
        "",
        data.ipv6_ppp_auth_mode || "auto",
        data.ipv6_ppp_username || "",
        data.ipv6_ppp_passtmp || "",
        data.pdp_type || "IP",
      ].join("($)");
      state[`ipv6_APN_configtmp${idx}`] = v6;
    }
    return { result: "success" };
  }

  if (goformId === "WLAN_SET_STA_REFRESH") {
    state.EX_APLIST = "0,0,Office-WiFi,4,6,WPA2PSK,CCMP,02:00:00:00:00:11";
    state.EX_APLIST1 = "";
    return { result: "success" };
  }

  if (goformId === "WLAN_SET_STA_CON" || goformId === "WLAN_SET_STA_DISCON") {
    const connecting = goformId === "WLAN_SET_STA_CON";
    state.EX_wifi_profile = connecting ? String(data.EX_wifi_profile) : "";
    state.EX_SSID1 = connecting ? String(data.EX_SSID1) : "";
    state.sta_ip_status = connecting ? "connect" : "disconnect";
    for (let i = 0; i < 10; i++) {
      const slot = i ? `wifi_profile${i}` : "wifi_profile";
      if (!state[slot]) continue;
      const fields = String(state[slot]).split(",");
      fields[2] = connecting && fields[0] === state.EX_wifi_profile ? "1" : "0";
      state[slot] = fields.join(",");
    }
    return { result: "success" };
  }

  if (goformId === "SEND_SMS") {
    const nextId = String(Date.now());
    smsMessages = [
      {
        id: nextId,
        number: String(data.Number || ""),
        content: String(data.MessageBody || ""),
        date: String(data.sms_time || "26;12;01;12;00;00;+8"),
        tag: "2",
        mem_store: "1",
        draft_group_id: "",
      },
      ...smsMessages,
    ];
    return { result: "success" };
  }

  if (goformId === "SAVE_SMS") {
    const nextId = String(Date.now());
    smsMessages = [
      {
        id: nextId,
        number: String(data.Number || ""),
        content: String(data.MessageBody || ""),
        date: String(data.sms_time || "26;12;01;12;00;00;+8"),
        tag: "4",
        mem_store: "1",
        draft_group_id: String(Date.now()),
      },
      ...smsMessages,
    ];
    return { result: "success" };
  }

  if (goformId === "DELETE_SMS") {
    const ids = new Set(
      String(data.msg_id || "")
        .split(";")
        .filter(Boolean),
    );
    smsMessages = smsMessages.filter((item) => !ids.has(item.id));
    return { result: "success" };
  }

  if (goformId === "ALL_DELETE_SMS") {
    const targetTag = String(data.tags || "");
    smsMessages = targetTag ? smsMessages.filter((item) => item.tag !== targetTag) : [];
    return { result: "success" };
  }

  if (goformId === "SET_MESSAGE_CENTER") {
    state.sms_para_sca = String(data.MessageCenter || "");
    state.sms_para_mem_store = String(data.save_location || "1");
    return { result: "success" };
  }

  if (goformId === "PBM_CONTACT_ADD") {
    const idx = String(data.add_index_pc || "-1");
    const entry = {
      pbm_id: idx !== "-1" && idx !== "" ? idx : String(Date.now()),
      pbm_name: String(data.name || ""),
      pbm_number: String(data.mobilephone_num || ""),
      pbm_home_number: String(data.homephone_num || ""),
      pbm_office_number: String(data.officephone_num || ""),
      pbm_email: String(data.email || ""),
      pbm_group: String(data.groupchoose || "common"),
      pbm_location: String(data.location || "1"),
    };
    if (idx !== "-1" && idx !== "") {
      pbmContacts = pbmContacts.map((item) => (item.pbm_id === idx ? entry : item));
    } else {
      pbmContacts = [...pbmContacts, entry];
    }
    state.pbm_data = pbmContacts;
    return { result: "success" };
  }

  if (goformId === "PBM_CONTACT_DEL") {
    const id = String(data.delete_id || "");
    pbmContacts = pbmContacts.filter((item) => item.pbm_id !== id);
    state.pbm_data = pbmContacts;
    return { result: "success" };
  }

  if (goformId === "USSD_PROCESS") {
    if (data.USSD_operator === "ussd_cancel") {
      ussdLastText = "";
    } else {
      const input = String(data.USSD_send_number || data.USSD_reply_number || "*100#");
      ussdLastText = asciiToHex(`运营商回复（${input}）：当前话费余额 88.50 元，状态正常。`);
    }
    return { result: "success" };
  }

  if (goformId === "WIFI_MAC_FILTER") {
    state.WIFI_MAC_FILTER_MODE = String(data.WIFI_MAC_FILTER_MODE || "0");
    if (data.WIFI_MAC_FILTER_WHITE_LIST !== undefined) {
      state.WIFI_MAC_FILTER_WHITE_LIST = String(data.WIFI_MAC_FILTER_WHITE_LIST);
    }
    if (data.WIFI_MAC_FILTER_BLACK_LIST !== undefined) {
      state.WIFI_MAC_FILTER_BLACK_LIST = String(data.WIFI_MAC_FILTER_BLACK_LIST);
    }
    return { result: "success" };
  }

  if (goformId === "UPNP_SETTING") {
    const enabled = String(data.upnp_setting_option || "0");
    state.upnpEnabled = enabled;
    state.upnp_setting_option = enabled;
    return { result: "success" };
  }

  if (goformId === "ADD_PORT_MAP") {
    state.PortMapEnable = String(data.portMapEnabled || "1");
    if (data.ip_address) {
      appendRuleSlot(
        "PortMapRules_",
        `${data.fromPort},${data.ip_address},${data.toPort},${data.protocol},${data.comment || ""}`,
      );
    }
    return { result: "success" };
  }

  if (goformId === "DEL_PORT_MAP") {
    deleteRuleSlots("PortMapRules_", data.delete_id);
    return { result: "success" };
  }

  if (goformId === "ADD_RATE_LIMIT") {
    state.RateLimitEnable = String(data.RateLimitEnable || "1");
    if (data.ip_address) {
      appendRuleSlot(
        "RateLimitRules_",
        `${data.ip_address},${data.download_speed || "0"},${data.upload_speed || "0"},${data.comment || ""}`,
      );
    }
    return { result: "success" };
  }

  if (goformId === "DEL_RATE_LIMIT") {
    deleteRuleSlots("RateLimitRules_", data.delete_id);
    return { result: "success" };
  }

  if (goformId === "ADD_IP_PORT_FILETER_V4V6") {
    const prefix = data.ip_version === "ipv6" ? "IPPortFilterRulesv6_" : "IPPortFilterRules_";
    appendRuleSlot(
      prefix,
      `${data.mac_address || ""},${data.sip_address || ""},${data.sFromPort || "0"}-${data.sToPort || "0"},${data.dip_address || ""},${data.dFromPort || "0"}-${data.dToPort || "0"},${data.protocol},${data.action},${data.comment || ""}`,
    );
    return { result: "success" };
  }

  if (goformId === "DEL_IP_PORT_FILETER_V4V6") {
    deleteRuleSlots("IPPortFilterRules_", data.delete_id);
    deleteRuleSlots("IPPortFilterRulesv6_", data.delete_id_v6);
    return { result: "success" };
  }

  if (goformId === "ADD_DEVICE") {
    const mac = String(data.mac || "").toUpperCase();
    if (mac && !childGroupList.some((item) => item.mac === mac)) {
      childGroupList = [...childGroupList, { mac, hostname: "儿童设备" }];
    }
    return { result: "success" };
  }

  if (goformId === "DEL_DEVICE") {
    const mac = String(data.mac || "").toUpperCase();
    childGroupList = childGroupList.filter((item) => item.mac !== mac);
    return { result: "success" };
  }

  if (goformId === "ADD_WHITE_SITE") {
    whiteSiteList = [
      ...whiteSiteList,
      {
        id: String(Date.now()),
        name: String(data.name || data.site || ""),
        site: String(data.site || ""),
      },
    ];
    return { result: "success" };
  }

  if (goformId === "REMOVE_WHITE_SITE") {
    const ids = new Set(String(data.ids || "").split(","));
    whiteSiteList = whiteSiteList.filter((item) => !ids.has(item.id));
    return { result: "success" };
  }

  if (goformId === "SAVE_TIME_LIMITED") {
    state.time_limited = String(data.time_limited || "");
    return { result: "success" };
  }

  if (goformId === "IF_UPGRADE") {
    const op = String(data.select_op || "");
    if (op === "check") {
      state.fota_new_version_state = "no_new_version";
      state.fota_current_upgrade_state = "check_complete";
    } else if (op === "0" || op === "2") {
      state.fota_current_upgrade_state = "idle";
    }
    return { result: "success" };
  }

  if (goformId === "RESULT_RESTORE") {
    state.fota_upgrade_result = "0";
    return { result: "success" };
  }

  if (goformId === "HTTPSHARE_MODE_SET") {
    state.sdcard_mode_option = data.mode_set === "http_share_mode" ? "1" : "0";
    return { result: "success" };
  }

  if (goformId === "HTTPSHARE_AUTH_SET") {
    state.HTTP_SHARE_STATUS = String(data.HTTP_SHARE_STATUS || "Disabled");
    state.HTTP_SHARE_WR_AUTH = String(data.HTTP_SHARE_WR_AUTH || "readOnly");
    state.HTTP_SHARE_FILE = String(data.HTTP_SHARE_FILE || "/mmc2/");
    return { result: "success" };
  }

  if (goformId === "GOFORM_HTTPSHARE_CHECK_FILE") {
    if (state.sd_card_state !== "1") return { result: "no_sdcard" };
    const target = normalizeSdPath(String(data.path_SD_CARD || "/mmc2"));
    if (target === "/mmc2" || target in sdTree) return { result: "exist" };
    const { parent, name } = splitSdParent(target);
    const exists = (sdTree[parent] || []).some((entry) => entry.fileName === name);
    return { result: exists ? "exist" : "noexist" };
  }

  if (goformId === "HTTPSHARE_ENTERFOLD") {
    if (state.sd_card_state !== "1") return { result: "no_sdcard" };
    const dir = normalizeSdPath(String(data.path_SD_CARD || "/mmc2"));
    const page = Math.max(1, Number(data.indexPage || 1));
    const list = sdTree[dir] || [];
    const slice = list.slice((page - 1) * 10, page * 10);
    return {
      result: {
        totalRecord: list.length,
        fileInfo: slice,
      },
    } as unknown as DeviceRecord;
  }

  if (goformId === "HTTPSHARE_NEW") {
    if (state.sd_card_state !== "1") return { result: "no_sdcard" };
    const target = normalizeSdPath(String(data.path_SD_CARD || ""));
    const { parent, name } = splitSdParent(target);
    sdTree[parent] = [
      ...(sdTree[parent] || []),
      {
        fileName: name,
        attribute: "document",
        size: 0,
        lastUpdateTime: Math.floor(Date.now() / 1000),
      },
    ];
    sdTree[target] = sdTree[target] || [];
    return { result: "success" };
  }

  if (goformId === "HTTPSHARE_FILE_RENAME") {
    if (state.sd_card_state !== "1") return { result: "no_sdcard" };
    const dir = normalizeSdPath(String(data.path_SD_CARD || "/mmc2"));
    const oldInfo = splitSdParent(String(data.OLD_NAME_SD_CARD || ""));
    const newInfo = splitSdParent(String(data.NEW_NAME_SD_CARD || ""));
    sdTree[dir] = (sdTree[dir] || []).map((entry) =>
      entry.fileName === oldInfo.name ? { ...entry, fileName: newInfo.name } : entry,
    );
    const oldSub = `${dir}/${oldInfo.name}`;
    const newSub = `${dir}/${newInfo.name}`;
    if (sdTree[oldSub]) {
      sdTree[newSub] = sdTree[oldSub];
      delete sdTree[oldSub];
    }
    return { result: "success" };
  }

  if (goformId === "HTTPSHARE_DEL") {
    if (state.sd_card_state !== "1") return { result: "no_sdcard" };
    const dir = normalizeSdPath(String(data.path_SD_CARD || "/mmc2"));
    const names = new Set(
      String(data.name_SD_CARD || "")
        .split("*")
        .filter(Boolean),
    );
    sdTree[dir] = (sdTree[dir] || []).filter((entry) => !names.has(entry.fileName));
    return { result: "success" };
  }

  if (goformId === "HTTPSHARE_UPLOAD_MOCK") {
    const dir = normalizeSdPath(String(data.path_SD_CARD || "/mmc2"));
    const fileName = String(data.fileName || "upload.bin");
    const size = Number(data.fileSize || 0);
    sdTree[dir] = [
      ...(sdTree[dir] || []),
      {
        fileName,
        attribute: "file",
        size,
        lastUpdateTime: Math.floor(Date.now() / 1000),
      },
    ];
    return { result: "success" };
  }

  for (const [key, value] of Object.entries(data)) {
    if (
      key === "goformId" ||
      key === "password" ||
      key === "oldPassword" ||
      key === "newPassword"
    ) {
      continue;
    }
    if (value !== undefined && value !== null) {
      state[key] = value as MockValue;
    }
  }

  return { ...(postDefaults[goformId] || postDefaults["*"] || { result: "success" }) };
}

export function mockServerConfig() {
  return {
    Title: "ZXIC Console (Mock)",
    is_r186x: false,
    Version: "mock",
  };
}
