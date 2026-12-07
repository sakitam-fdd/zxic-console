import { HardDrive, LockKeyhole, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useTheme } from "@/app/theme-provider";
import { BrandMark } from "@/components/brand-mark";
import { Button, Card, PasswordInput } from "@/components/ui/primitives";
import { getLoginData, login } from "@/features/device/api";
import { useDeviceStore } from "@/features/device/store";

const mockMode = import.meta.env.PUBLIC_MOCK === "true";
const MAX_LOGIN_ATTEMPTS = 5;

function formatLockCountdown(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [failLeft, setFailLeft] = useState(MAX_LOGIN_ATTEMPTS);
  const [lockSeconds, setLockSeconds] = useState(0);
  const [guestSdAvailable, setGuestSdAvailable] = useState(false);
  const authStatus = useDeviceStore((state) => state.authStatus);
  const setAuthStatus = useDeviceStore((state) => state.setAuthStatus);
  const setPasswordChanged = useDeviceStore((state) => state.setPasswordChanged);
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    async function syncLoginState() {
      try {
        const data = await getLoginData();
        if (!active) return;
        const left = data.psw_fail_num_str ? Number(data.psw_fail_num_str) : MAX_LOGIN_ATTEMPTS;
        const lock = data.login_lock_time ? Number(data.login_lock_time) : 0;
        setFailLeft(Number.isFinite(left) ? left : MAX_LOGIN_ATTEMPTS);
        setLockSeconds(left <= 0 && lock > 0 ? lock : 0);
        setGuestSdAvailable(
          data.sd_card_state === "1" &&
            data.sdcard_mode_option === "1" &&
            data.HTTP_SHARE_STATUS === "Enabled",
        );
      } catch {
        // Ignore transient read errors before login
      }
    }
    void syncLoginState();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      void getLoginData()
        .then((data) => {
          const left = data.psw_fail_num_str ? Number(data.psw_fail_num_str) : MAX_LOGIN_ATTEMPTS;
          const lock = data.login_lock_time ? Number(data.login_lock_time) : 0;
          setFailLeft(Number.isFinite(left) ? left : MAX_LOGIN_ATTEMPTS);
          if (left > 0 || lock <= 0) {
            setLockSeconds(0);
          } else {
            setLockSeconds(lock);
          }
        })
        .catch(() => {
          setLockSeconds((current) => Math.max(0, current - 1));
        });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds]);

  if (authStatus === "authenticated") return <Navigate to="/" replace />;

  const locked = failLeft <= 0 && lockSeconds > 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (password.length < 4) {
      toast.error("请输入至少 4 位设备管理密码");
      return;
    }
    setLoading(true);
    try {
      const response = await login(password);
      if (["0", "4"].includes(String(response.result))) {
        let nextRoute = "/";
        try {
          const info = await getLoginData();
          setPasswordChanged(info.psw_changed !== "0");
          if (
            info.modem_main_state === "modem_waitpin" ||
            info.modem_main_state === "modem_waitpuk"
          ) {
            toast.warning("SIM 卡需要输入 PIN 或 PUK 码才能解锁网络");
            nextRoute = "/advanced/pin";
          } else if (info.modem_main_state === "modem_imsi_waitnck") {
            toast.warning("设备处于网络锁状态，请输入解锁码");
            nextRoute = "/advanced/sim";
          } else {
            toast.success("设备连接成功");
          }
        } catch {
          toast.success("设备连接成功");
        }
        setAuthStatus("authenticated");
        navigate(nextRoute, { replace: true });
        return;
      }

      if (response.result === "3") {
        try {
          const data = await getLoginData();
          const left = data.psw_fail_num_str ? Number(data.psw_fail_num_str) : MAX_LOGIN_ATTEMPTS;
          const lock = data.login_lock_time ? Number(data.login_lock_time) : 0;
          setFailLeft(Number.isFinite(left) ? left : MAX_LOGIN_ATTEMPTS);
          if (left <= 0 && lock > 0) {
            setLockSeconds(lock);
            toast.error(`密码错误次数过多，请 ${formatLockCountdown(lock)} 后再试`);
          } else if (left < MAX_LOGIN_ATTEMPTS) {
            toast.error(`设备管理密码错误，还可尝试 ${left} 次`);
          } else {
            toast.error("设备管理密码错误");
          }
        } catch {
          toast.error("设备管理密码错误");
        }
        return;
      }

      const message =
        response.result === "2" ? "已有管理员会话，请先退出或稍后重试" : "登录失败，请检查设备状态";
      toast.error(message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法连接设备");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="surface-grid relative flex min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute -left-32 top-10 size-[32rem] rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 right-0 size-[36rem] rounded-full bg-blue-500/8 blur-3xl" />

      <div className="relative hidden flex-1 flex-col justify-between p-12 lg:flex xl:p-16">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-xl shadow-primary/20">
            <BrandMark className="size-6" />
          </div>
          <div>
            <p className="font-semibold">ZXIC Console</p>
            <p className="text-xs tracking-[0.15em] text-muted-foreground">DEVICE CONTROL</p>
          </div>
        </div>
        <div className="max-w-2xl">
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Portable network, clearly managed
          </p>
          <h1 className="font-display text-balance text-5xl font-semibold leading-[1.08] tracking-[-0.04em] xl:text-6xl">
            ZXIC Console
          </h1>
          <p className="font-display mt-4 text-balance text-3xl font-medium tracking-tight text-foreground/90 xl:text-4xl">
            你的随身网络，现在更清晰。
          </p>
          <p className="mt-6 max-w-xl text-lg leading-8 text-muted-foreground">
            从蜂窝信号、实时流量到 Wi-Fi 与高级设备参数，在一个安静、可靠的界面中完成管理。
          </p>
        </div>
        <p className="text-xs text-muted-foreground">仅连接到你的本地设备，不传输云端数据。</p>
      </div>

      <div className="relative flex w-full flex-1 items-center justify-center px-4 py-8 sm:p-6 lg:w-[520px] lg:flex-none lg:border-l lg:border-border/70 lg:bg-background/55 lg:backdrop-blur-xl">
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-4 sm:right-5 sm:top-5"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "切换浅色模式" : "切换深色模式"}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </Button>
        <Card className="w-full max-w-md border-border/70 bg-card/82 p-5 shadow-2xl sm:p-8">
          <div className="mb-6 sm:mb-8 lg:hidden">
            <div className="mb-4 flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <BrandMark className="size-6" />
            </div>
            <p className="font-semibold">ZXIC Console</p>
            <p className="mt-1 text-xs text-muted-foreground">设备控制台</p>
          </div>
          <div className="text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              欢迎回来
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">连接设备控制台</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {mockMode
                ? "当前为 Mock 离线演示，不连接真实设备。输入任意至少 4 位密码即可进入。"
                : "设备登录只校验管理密码，不校验用户名。请使用设备标签或你已设置的密码。"}
            </p>
          </div>

          {locked ? (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              密码连续错误已达上限，请等待 {formatLockCountdown(lockSeconds)} 后重试。
            </div>
          ) : null}

          <form onSubmit={submit} className="mt-7 grid w-full gap-5 text-left">
            <div className="flex w-full flex-col gap-2">
              <label htmlFor="password" className="block text-sm font-medium leading-none">
                设备管理密码
              </label>
              <PasswordInput
                id="password"
                autoFocus
                autoComplete="current-password"
                disabled={locked}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                leftIcon={<LockKeyhole className="size-4" />}
                placeholder="输入管理密码"
              />
            </div>
            <Button type="submit" size="lg" className="w-full" loading={loading} disabled={locked}>
              连接设备
            </Button>
          </form>

          {guestSdAvailable ? (
            <div className="mt-5 border-t border-border/70 pt-4">
              <Link
                to="/httpshare-guest"
                className="inline-flex items-center gap-2 text-xs font-medium text-primary hover:underline"
              >
                <HardDrive className="size-3.5" />
                免登录浏览共享 SD 卡文件
              </Link>
            </div>
          ) : null}

          <p className="mt-6 text-left text-xs leading-5 text-muted-foreground">
            {mockMode
              ? "Mock 数据来自脱敏 HAR 快照，仅供界面调试。"
              : "密码至少 4 位。忘记密码时请查看设备标签或联系管理员。"}
          </p>
        </Card>
      </div>
    </div>
  );
}
