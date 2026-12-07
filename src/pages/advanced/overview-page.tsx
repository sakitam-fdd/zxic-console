import { Link } from "react-router-dom";
import { advancedOverview, navigation } from "@/app/navigation";
import { PageHeader } from "@/components/page";
import { useDeviceStore } from "@/features/device/store";

export default function AdvancedOverviewPage() {
  const capabilities = useDeviceStore((state) => state.capabilities);
  const items = navigation.find((group) => group.items.includes(advancedOverview))?.items;
  return (
    <div className="space-y-6">
      <PageHeader title="高级设置" description="管理 SIM 卡、蜂窝网络和设备系统。" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items
          ?.filter(
            (item) =>
              item !== advancedOverview && (!item.capability || capabilities[item.capability]),
          )
          .map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="flex items-center gap-4 rounded-xl border border-border bg-card p-5 hover:border-primary focus-visible:ring-2"
            >
              <item.icon className="size-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="font-medium">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.description}</p>
              </div>
            </Link>
          ))}
      </div>
    </div>
  );
}
