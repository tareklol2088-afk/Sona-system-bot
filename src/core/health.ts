export interface HealthReport {
  ok: boolean;
  /** `standby` is healthy: Railway stops the old version only after the new one passes the check. */
  state: 'standby' | 'connecting' | 'ready' | 'disconnected' | 'stopping';
  database: boolean;
}
