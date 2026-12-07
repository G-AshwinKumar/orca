import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

/** Footer in the single-agent model picker when a paired remote server is too old to switch agents. */
export function HarnessSwitchHostUpdateNotice({
  host,
  onUpdate
}: {
  host: string
  onUpdate: () => void
}): React.JSX.Element {
  const t = useTranslate()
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
