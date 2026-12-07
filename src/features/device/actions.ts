import { toast } from "sonner";
import { resultSucceeded } from "@/lib/utils";

export async function submitDevice(
  request: Promise<Record<string, string>>,
  successMessage: string,
  options?: { allowProcessing?: boolean },
) {
  const result = await request;
  if (!resultSucceeded(result, options)) {
    throw new Error("设备没有接受此次操作");
  }
  toast.success(successMessage);
  return result;
}
