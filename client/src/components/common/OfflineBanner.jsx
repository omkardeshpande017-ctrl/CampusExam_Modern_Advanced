import { useOnlineStatus } from "../../hooks/useOnlineStatus";
export default function OfflineBanner() {
  const online = useOnlineStatus();
  return online ? null : (
    <div className="offline-banner" role="status">
      Offline — changes may not sync until connection returns.
    </div>
  );
}
