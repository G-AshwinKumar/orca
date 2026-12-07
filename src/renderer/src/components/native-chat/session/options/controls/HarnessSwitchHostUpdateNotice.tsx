import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { runtimeEnvironmentById } from '@/runtime/hosts/runtime-environment-catalog-index'
import { useAppStateValue } from '@/store/retained-views/app-state-view'
import { isListedRemoteServer } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { structuredAgentSessionHostPlace } from '../../../pane/ownership/use-structured-agent-session-host-label'

/** Footer in the single-agent model picker when a paired remote server is too old to switch agents. */
export function HarnessSwitchHostUpdateNotice({
  environmentId,
  onUpdate
}: {
  environmentId: string
  onUpdate: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  // Select only the catalog reference so unrelated app-store writes skip lookups and rerenders.
  const runtimeEnvironments = useAppStateValue((state) => state.runtimeEnvironments)
  const host = useMemo(() => {
    const env = runtimeEnvironmentById(runtimeEnvironments, environmentId)
    if (!env || !isListedRemoteServer(env)) {
      return null
    }
    const name = env.name.trim()
    return structuredAgentSessionHostPlace(true, name && name !== environmentId ? name : null, t)
  }, [runtimeEnvironments, environmentId, t])
  if (host === null) {
    return null
  }
  return (
    <div
      role="status"
      className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-2.5 py-1.5 text-xs text-muted-foreground"
    >
      <span className="min-w-0">
        {t(
          'components.native-chat.harnessSwitch.hostUpdate',
          'Update Orca on {{host}} to switch agents',
          { host }
        )}
      </span>
      <Button type="button" variant="outline" size="xs" className="shrink-0" onClick={onUpdate}>
        {t('agentCliUpdate.update', 'Update')}
      </Button>
    </div>
  )
}
