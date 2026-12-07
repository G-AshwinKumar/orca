// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type {
  SessionOptionDescriptor,
  SessionOptionsSurface
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import { NativeChatPaneLifetime } from '../../../pane/ownership/native-chat-pane-lifetime'
import { TooltipProvider } from '../../../../ui/tooltip'
import { NativeChatSessionOptionPickers } from './NativeChatSessionOptionPickers'
import type { NativeChatHarnessSwitchControl } from '../structured/use-native-chat-harness-switch'

const { released } = vi.hoisted(() => ({ released: vi.fn(() => true) }))

vi.mock(
  '../../../../../../../shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch-release',
  () => ({ isAgentSessionProviderSwitchReleased: released })
)

const LIVE: SessionOptionDescriptor[] = [
  {
    id: 'model',
    category: 'model',
    label: 'Model',
    transport: 'agent-session',
    settable: true,
    valueSource: 'reported',
    kind: {
      type: 'select',
      currentValue: 'Opus',
      choices: [
        { value: 'Opus', label: 'Opus' },
        { value: 'Sonnet', label: 'Sonnet' }
      ]
    }
  }
]

function makeSurface(hostUpdate?: { host: string }): SessionOptionsSurface {
  return {
    ...(hostUpdate ? { hostUpdate } : {}),
    getSnapshot: () => LIVE,
    subscribe: () => () => {},
    setOption: async () => ({ snapshot: LIVE }),
    invokeAction: async () => ({ snapshot: LIVE })
  }
}

beforeEach(() => {
  released.mockReturnValue(true)
  useAppStore.setState({ remoteServerUpdateDialogOpen: false })
})

afterEach(() => {
  cleanup()
  useAppStore.setState({ remoteServerUpdateDialogOpen: false })
})

it('closes the popover and opens the remote server update dialog without stealing focus back', async () => {
  const focusComposer = vi.fn()
  render(
    <NativeChatPaneLifetime isVisible shown conversationKey="chat">
      <TooltipProvider>
        <NativeChatSessionOptionPickers
          surface={makeSurface({ host: 'Mac Mini' })}
          snapshot={LIVE}
          isWorking={false}
          focusComposer={focusComposer}
        />
      </TooltipProvider>
    </NativeChatPaneLifetime>
  )

  const trigger = screen.getByRole('button', { name: 'Model Opus' })
  trigger.focus()
  await act(async () => {
    fireEvent.click(trigger)
  })

  const status = screen.getByRole('status')
  expect(status.textContent).toContain('Mac Mini')

  const updateButton = screen.getByRole('button', { name: 'Update' })
  vi.useFakeTimers()
  try {
    await act(async () => {
      fireEvent.click(updateButton)
      await vi.runAllTimersAsync()
    })
  } finally {
    vi.useRealTimers()
  }

  expect(useAppStore.getState().remoteServerUpdateDialogOpen).toBe(true)
  expect(screen.queryByRole('status')).toBeNull()
  expect(focusComposer).not.toHaveBeenCalled()
  expect(document.activeElement).not.toBe(trigger)
})

it('does not leave a stale pick focus-return after picking an option and clicking Update', async () => {
  const focusComposer = vi.fn()
  render(
    <NativeChatPaneLifetime isVisible shown conversationKey="chat">
      <TooltipProvider>
        <NativeChatSessionOptionPickers
          surface={makeSurface({ host: 'Mac Mini' })}
          snapshot={LIVE}
          isWorking={false}
          focusComposer={focusComposer}
        />
      </TooltipProvider>
    </NativeChatPaneLifetime>
  )

  const trigger = screen.getByRole('button', { name: 'Model Opus' })
  await act(async () => {
    fireEvent.click(trigger)
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('option', { name: 'Sonnet' }))
  })

  vi.useFakeTimers()
  try {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Update' }))
      await vi.runAllTimersAsync()
    })
    expect(focusComposer).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(trigger)
    })
    const status = screen.getByRole('status')
    await act(async () => {
      fireEvent.keyDown(status, { key: 'Escape' })
      await vi.runAllTimersAsync()
    })
  } finally {
    vi.useRealTimers()
  }

  expect(focusComposer).not.toHaveBeenCalled()
})

it('does not render the host update footer in the multi-agent switcher branch', () => {
  const harnessSwitch: NativeChatHarnessSwitchControl = {
    activeAgent: 'claude',
    selectedAgent: 'claude',
    pendingSwitch: null,
    switching: false,
    entries: [],
    switchTo: async () => true
  }
  render(
    <NativeChatPaneLifetime isVisible shown conversationKey="chat">
      <TooltipProvider>
        <NativeChatSessionOptionPickers
          surface={makeSurface({ host: 'Mac Mini' })}
          snapshot={LIVE}
          isWorking={false}
          harnessSwitch={harnessSwitch}
          defaultOpen
        />
      </TooltipProvider>
    </NativeChatPaneLifetime>
  )

  expect(screen.queryByRole('button', { name: 'Update' })).toBeNull()
})
