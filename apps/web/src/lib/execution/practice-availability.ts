import "server-only";
import { resolveDeploymentConfig } from "@/config/deployment";
import { BROWSER_NOTE, type ExecutionAvailabilityInfo } from "@/config/execution";
import { resolveSubmissionExecutionAvailability } from "./engine";

export function practiceAvailability(): ExecutionAvailabilityInfo {
  if (resolveDeploymentConfig().mode === "online_practice")
    return { enabled: true, mode: "browser", isSimulated: false, message: BROWSER_NOTE };
  const availability = resolveSubmissionExecutionAvailability();
  if (!availability.enabled)
    return { enabled: false, mode: "disabled", isSimulated: false, message: availability.message };
  return {
    ...availability,
    message: availability.isSimulated
      ? "Mock execution active for local development."
      : "Isolated local sandbox active.",
  };
}
