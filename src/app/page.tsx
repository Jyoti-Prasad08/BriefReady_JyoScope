import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Workspace } from "@/components/Workspace";

export default function Home() {
  return (
    <ErrorBoundary>
      <Workspace />
    </ErrorBoundary>
  );
}
