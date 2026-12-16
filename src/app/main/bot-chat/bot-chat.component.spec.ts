import { ComponentFixture, TestBed } from '@angular/core/testing';
import {  expect, vi } from 'vitest';

import { BotChatComponent } from './bot-chat.component';
import { MainComponent } from '../main.component';
import { signal } from '@angular/core';

import { CHAT_CLIENT } from './chat-client';
import type { BotDefinition } from '../../../../amplify/data/bots';

const bots = [
  { definition: 'analyst', name: 'Analista', capabilities: 'Analizza eventi nel database' },
  { definition: 'detective', name: 'Detective', capabilities: 'Analizza eventi e cerca riscontri sul web' }
] as const satisfies readonly BotDefinition[]

type BotId = (typeof bots)[number]['definition']

interface MockStreamEvent {
  associatedUserMessageId: string
  contentBlockIndex?: number
  contentBlockDeltaIndex?: number
  text?: string
  stopReason?: string
}

interface StreamCallbacks {
  next: (event: MockStreamEvent) => void
  error: (error: Error) => void
}

function createRouteMock() {
  let callbacks: StreamCallbacks | undefined

  const unsubscribe = vi.fn()

  const sendMessage = vi.fn().mockResolvedValue({
    data: { id: 'user-message' },
    errors: undefined
  })
  const listMessages = vi.fn().mockResolvedValue({
    data: [],
    errors: undefined
  })

  const onStreamEvent = vi.fn((value: StreamCallbacks) => {
    callbacks = value;
    return { unsubscribe }
  })

  const conversation = {
    id: 'conversation-id',
    sendMessage,
    listMessages,
    onStreamEvent,
  }

  const create = vi.fn().mockResolvedValue({
    data: conversation,
    errors: undefined
  })
  const list = vi.fn().mockResolvedValue({
    data: [],
    errors: undefined
  })
  const get = vi.fn().mockResolvedValue({
    data: conversation,
    errors: undefined
  })

  return {
    create,
    get,
    list,
    listMessages,
    sendMessage,
    onStreamEvent,
    unsubscribe,
    conversation,

    emit(event: MockStreamEvent) {
      if (!callbacks) throw new Error('Subscription non inizializzata')
      callbacks.next(event);
    },

    fail(error: Error) {
      if (!callbacks) throw new Error('Subscription non inizializzata')
      callbacks.error(error);
    }
  }
}

describe('BotChatComponent', () => {
  let fixture: ComponentFixture<BotChatComponent>
  let component: BotChatComponent
  let element: HTMLElement
  let routes: Record<BotId, ReturnType<typeof createRouteMock>>
  let getDailyAiUsage: ReturnType<typeof vi.fn>
  let addEstimatedBedrockOutputTokens: ReturnType<typeof vi.fn>
  beforeEach(async () => {
    getDailyAiUsage = vi.fn().mockResolvedValue({
      data: { credits: 0 },
      errors: undefined
    })
    addEstimatedBedrockOutputTokens = vi.fn().mockResolvedValue({
      data: true,
      errors: undefined
    })

    routes = {
      analyst: createRouteMock(),
      detective: createRouteMock()
    }

    await TestBed.configureTestingModule({
      imports: [BotChatComponent],
      providers: [
        {
          provide: CHAT_CLIENT,
          useValue: {
            conversations: routes,
            models: { DailyAiUsage: { get: getDailyAiUsage } },
            mutations: {
              addEstimatedBedrockOutputTokens
            }
          }
        },
        {
          provide: MainComponent,
          useValue: {
            help: signal(null),
            isLoading: signal(false),
            userProfile: {
              user: signal({ getId: () => 'u1' })
            }
          }
        }
      ]
    }).compileComponents()

    fixture = TestBed.createComponent(BotChatComponent)
    
    component = fixture.componentInstance
    element = fixture.nativeElement
    
    const selectBot = vi.spyOn(component, 'selectBot').mockImplementation((_id: BotId) => new Promise<void>(() => {}))
    fixture.detectChanges()
    selectBot.mockRestore()
  })

  afterEach(() => {
    fixture.destroy()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  // "open" button moved outside component
  // function launcher(): HTMLButtonElement {
  //   return element.querySelector('button[title="Chat IA"]')!
  // }

  function panel(): HTMLElement {
    return element.querySelector('.chat-window')!
  }

  async function send(text = 'Analizza gli eventi'): Promise<void> {
    component.text.set(text)
    await component.send()
    fixture.detectChanges()
  }

  function finish(bot: BotId = 'analyst', userId = 'u1'): void {
    routes[bot].emit({
      associatedUserMessageId: userId,
      contentBlockIndex: 0,
      stopReason: 'end_turn'
    })
    fixture.detectChanges()
  }

  async function finishIntroduction(bot: BotId): Promise<void> {
    await vi.waitFor(() => expect(routes[bot].sendMessage).toHaveBeenCalledTimes(1))
    routes[bot].emit({
      associatedUserMessageId: 'introduction-user',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Ciao, sono il tuo assistente.'
    })
    routes[bot].emit({
      associatedUserMessageId: 'introduction-user',
      stopReason: 'end_turn'
    })
    fixture.detectChanges()
  }

  it.each(bots)(
    'sends message to the route of bot $definition',
    async bot => {
      component.selectBot(bot.definition)
      await finishIntroduction(bot.definition)
      component.text.set('Formula una ipotesi')

      await component.send()

      expect(component.session().error).toBe('')
      expect(routes[bot.definition].create).toHaveBeenCalledTimes(1)

      expect(routes[bot.definition].sendMessage).toHaveBeenLastCalledWith({
        content: [{ text: 'Formula una ipotesi' }],
        aiContext: { botDefinition: bot.definition }
      })
    }
  )

  it('selects the default bot and sends its introduction on init', async () => {
    await component.selectBot('analyst')
    await finishIntroduction('analyst')

    expect(component.botId()).toBe('analyst')
    expect(routes.analyst.create).toHaveBeenCalledTimes(1)
    expect(routes.analyst.sendMessage).toHaveBeenCalledWith({
      content: [{ text: expect.stringContaining('Presentati brevemente') }],
      aiContext: { botDefinition: 'analyst' }
    })
  })

  it('starts closed with the Analyst bot selected', () => {
    expect(component.opened()).toBe(false);
    expect(component.botId()).toBe('analyst');

    expect(panel().classList.contains('is-open')).toBe(false);
    expect(panel().hasAttribute('inert')).toBe(true);
    //expect(launcher().getAttribute('aria-expanded')).toBe('false');
  })

  it('opens and closes the panel from the button', () => {
    //launcher().click()
    component.opened.set(true)
    fixture.detectChanges()

    expect(component.opened()).toBe(true)
    expect(panel().classList.contains('is-open')).toBe(true)
    expect(panel().hasAttribute('inert')).toBe(false)
    //expect(launcher().getAttribute('aria-expanded')).toBe('true')

    //launcher().click()
    component.opened.set(false)
    fixture.detectChanges()

    expect(component.opened()).toBe(false)
    expect(panel().classList.contains('is-open')).toBe(false)
    expect(panel().hasAttribute('inert')).toBe(true)
  })

  /** TODO: Conflicts with other keyboard shortcuts, review all Escape key handling
  it('closes the panel by pressing Escape', () => {
    launcher().click()
    fixture.detectChanges()

    panel().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true
      })
    )
    fixture.detectChanges() 

    expect(component.opened()).toBe(false)
  })
  */

  it('changes bot via the selector', async () => {
    const selected = element.querySelector('button[id="btn-detective"]') as HTMLButtonElement
    component.isBotMenuOpen.set(true)
    fixture.detectChanges()
    selected.focus()

    selected.click()
    fixture.detectChanges()
    await vi.waitFor(() => expect(routes.detective.sendMessage).toHaveBeenCalledTimes(1))

    expect(component.botId()).toBe('detective');
    expect(component.bot()?.capabilities).toBe('Analizza eventi e cerca riscontri sul web')
    expect(document.activeElement).toBe(element.querySelector('[aria-label="Seleziona bot"]'))
    expect(element.querySelector('.bot-dropdown')?.hasAttribute('aria-hidden')).toBe(true)
    expect(routes.detective.sendMessage).toHaveBeenCalledWith({
      content: [{ text: expect.stringContaining('Presentati brevemente') }],
      aiContext: { botDefinition: 'detective' }
    })
    expect(element.querySelector('.message.user')).toBeNull()

    routes.detective.emit({
      associatedUserMessageId: 'introduction-user',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Ciao, sono il tuo assistente.'
    })
    finish('detective', 'introduction-user')
    expect(element.querySelector('.message:not(.user)')?.textContent)
      .toContain('Ciao, sono il tuo assistente.')

    component.selectBot('detective')
    expect(routes.detective.sendMessage).toHaveBeenCalledTimes(1)
  })

  it('does not send empty messages or messages composed of spaces', async () => {
    await send('   ');

    expect(routes.analyst.create).not.toHaveBeenCalled();
    expect(component.session().messages).toEqual([]);
    expect(component.session().busy).toBe(false);
  });

  it('creates the conversation, subscribes to streaming and sends', async () => {
    await send('  Analizza gli eventi  ');

    expect(routes.analyst.create).toHaveBeenCalledTimes(1);
    expect(routes.analyst.onStreamEvent).toHaveBeenCalledTimes(1);

    expect(
      routes.analyst.onStreamEvent.mock.invocationCallOrder[0]
    ).toBeLessThan(
      routes.analyst.sendMessage.mock.invocationCallOrder[0]
    );

    expect(routes.analyst.sendMessage).toHaveBeenCalledWith({
      content: [{ text: 'Analizza gli eventi' }],
      aiContext: { botDefinition: 'analyst' }
    });

    expect(component.text()).toBe('');
    expect(component.session().busy).toBe(true);

    expect(component.session().messages).toEqual([
      expect.objectContaining({
        role: 'user',
        text: 'Analizza gli eventi'
      })
    ]);

    expect(element.querySelector('.message.user')?.textContent)
      .toContain('Analizza gli eventi');

    expect(component.dailyAiUsage()).toBe(0)
    expect(element.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow'))
      .toBe('0')
  });

  it('records estimated Bedrock output and refreshes combined credits', async () => {
    getDailyAiUsage.mockResolvedValue({
      data: { credits: 2.402 },
      errors: undefined
    })

    await send()
    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Risposta'
    })
    finish()

    await vi.waitFor(() => expect(component.dailyAiUsage()).toBe(2.402))
    expect(addEstimatedBedrockOutputTokens).toHaveBeenCalledWith({
      estimatedTokens: 2
    })
    expect(getDailyAiUsage).toHaveBeenCalledWith({
      id: `u1#${new Date().toISOString().slice(0, 10)}`
    })
  })

  it('does not send a bot request when the daily AI credit limit is reached', async () => {
    getDailyAiUsage.mockResolvedValue({
      data: { credits: 10 },
      errors: undefined
    })

    await send()

    expect(routes.analyst.create).not.toHaveBeenCalled()
    expect(routes.analyst.sendMessage).not.toHaveBeenCalled()
    expect(component.session().error).toContain('limite giornaliero')
  })

  it('does not allow a second send while the bot is responding', async () => {
    await send('Prima domanda');
    await send('Seconda domanda');

    expect(routes.analyst.sendMessage).toHaveBeenCalledTimes(1);
    expect(component.session().messages).toHaveLength(1);
  });

  it('reorders fragments and ignores duplicates', async () => {
    await send();

    const emit = (
      block: number,
      delta: number,
      text: string
    ) => routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: block,
      contentBlockDeltaIndex: delta,
      text
    });

    // Arrivo intenzionalmente fuori ordine.
    emit(0, 1, 'mondo');
    emit(1, 0, 'Secondo paragrafo');
    emit(0, 0, 'Ciao ');
    emit(0, 1, 'mondo'); // Duplicato

    fixture.detectChanges();

    const replies = component.session().messages.filter(
      message => message.role === 'assistant'
    );

    expect(replies).toHaveLength(1);
    expect(replies[0].text)
      .toBe('Ciao mondo\n\nSecondo paragrafo');

    expect(element.querySelector('.message:not(.user)')?.textContent)
      .toContain('Secondo paragrafo');
  });

  it('renders basic markdown while treating raw HTML as text', async () => {
    await send()

    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: '**grassetto** *corsivo* `codice`\n<script>alert(1)</script>'
    })
    fixture.detectChanges()

    const reply = element.querySelector<HTMLElement>('.message:not(.user) div')!
    expect(reply.querySelector('strong')?.textContent).toBe('grassetto')
    expect(reply.querySelector('em')?.textContent).toBe('corsivo')
    expect(reply.querySelector('code')?.textContent).toBe('codice')
    expect(reply.querySelector('br')).not.toBeNull()
    expect(reply.querySelector('script')).toBeNull()
    expect(reply.textContent).toContain('<script>alert(1)</script>')
  })

  it('ignores fragments with missing indices', async () => {
    await send();

    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      text: 'Frammento senza delta index'
    });

    expect(component.session().messages).toHaveLength(1);
  });

  it('unblocks the form at the end of the response', async () => {
    await send()

    expect(component.session().busy).toBe(true)
    expect(element.querySelector('.composer .stop-button')?.textContent?.trim())
      .toBe('Interrompi')

    finish()

    expect(component.session().busy).toBe(false)
    
    await fixture.whenStable()
    fixture.detectChanges()

    const input = element.querySelector<HTMLInputElement>('input[name="message"]')
    expect(input!.disabled).toBe(false)
    expect(element.querySelector('.composer .action-button')?.textContent?.trim())
      .toBe('Invia')
  })

  it('stops the visible stream and marks the partial answer as interrupted', async () => {
    await send()

    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Risposta parziale'
    })
    fixture.detectChanges()

    const stopButton = element.querySelector<HTMLButtonElement>(
      '.composer button[aria-label="Interrompi risposta del bot"]'
    )
    expect(stopButton).not.toBeNull()
    stopButton!.click()
    fixture.detectChanges()

    expect(component.session().busy).toBe(false)
    expect(component.session().conversation).toBeUndefined()
    expect(routes.analyst.unsubscribe).toHaveBeenCalledTimes(1)
    expect(component.session().messages.at(-1)).toMatchObject({
      role: 'assistant',
      text: 'Risposta parziale',
      interrupted: true
    })
    expect(element.textContent).toContain('La prossima domanda inizierà una nuova conversazione.')

    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 1,
      text: ' ignorata'
    })

    expect(component.session().messages.at(-1)?.text).toBe('Risposta parziale')
  })

  it('starts a new persisted conversation after stopping a response', async () => {
    await send()
    component.stopResponse()

    await send('Nuova domanda')

    expect(routes.analyst.list).not.toHaveBeenCalled()
    expect(routes.analyst.create).toHaveBeenCalledTimes(2)
  })

  it('ignores send failures that arrive after stopping the response', async () => {
    let rejectSend!: (error: Error) => void
    routes.analyst.sendMessage.mockImplementationOnce(
      () => new Promise((_, reject) => {
        rejectSend = reject
      })
    )

    component.text.set('Domanda')
    const sending = component.send()
    await vi.waitFor(() => expect(routes.analyst.sendMessage).toHaveBeenCalledTimes(1))

    component.stopResponse()
    rejectSend(new Error('Request aborted locally'))
    await sending

    expect(component.session().busy).toBe(false)
    expect(component.session().error).toBe('')
  })

  it('reuses the conversation for subsequent messages', async () => {
    await send('Prima domanda');
    finish();

    await send('Seconda domanda');

    expect(routes.analyst.create).toHaveBeenCalledTimes(1);
    expect(routes.analyst.onStreamEvent).toHaveBeenCalledTimes(1);
    expect(routes.analyst.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('resumes the latest persisted conversation with its messages', async () => {
    routes.analyst.list.mockResolvedValueOnce({
      data: [{ id: 'conversation-id' }],
      errors: undefined
    })
    routes.analyst.listMessages.mockResolvedValueOnce({
      data: [
        {
          id: 'previous-user',
          role: 'user',
          createdAt: '2026-01-01T10:00:00.000Z',
          content: [{ text: 'Domanda precedente' }]
        },
        {
          id: 'previous-assistant',
          role: 'assistant',
          createdAt: '2026-01-01T10:00:01.000Z',
          content: [{ text: 'Risposta precedente' }]
        }
      ],
      errors: undefined
    })

    await component.selectBot('analyst')
    await finishIntroduction('analyst')
    await send('Domanda di seguito')

    expect(routes.analyst.create).not.toHaveBeenCalled()
    expect(routes.analyst.get).toHaveBeenCalledWith({ id: 'conversation-id' })
    expect(routes.analyst.sendMessage).toHaveBeenCalledTimes(2)
    expect(component.visibleMessages().map(message => message.text)).toEqual([
      'Domanda precedente',
      'Risposta precedente',
      'Ciao, sono il tuo assistente.',
      'Domanda di seguito'
    ])
  })

  it('starts a new conversation when a persisted conversation has no ID', async () => {
    routes.analyst.list.mockRejectedValueOnce(
      new Error('An error occurred converting a analyst conversation: Missing ID')
    )

    await component.selectBot('analyst')
    await finishIntroduction('analyst')

    expect(routes.analyst.create).toHaveBeenCalledTimes(1)
    expect(routes.analyst.sendMessage).toHaveBeenCalledTimes(1)
    expect(component.session().notice)
      .toBe('La conversazione precedente non è disponibile. Ne inizieremo una nuova.')

    await send('Nuova domanda')

    expect(routes.analyst.sendMessage).toHaveBeenCalledTimes(2)
  })

  it('does not send another introduction when one is already in conversation history', async () => {
    routes.analyst.list.mockResolvedValueOnce({
      data: [{ id: 'conversation-id' }],
      errors: undefined
    })
    routes.analyst.listMessages.mockResolvedValueOnce({
      data: [
        {
          id: 'previous-introduction',
          role: 'user',
          createdAt: '2026-01-01T10:00:00.000Z',
          content: [{
            text: "Presentati brevemente all'utente in italiano: spiega chi sei e in cosa puoi aiutarlo. Non menzionare questo messaggio interno."
          }]
        },
        {
          id: 'previous-answer',
          role: 'assistant',
          createdAt: '2026-01-01T10:00:01.000Z',
          content: [{ text: 'Ciao, sono l’assistente.' }]
        }
      ],
      errors: undefined
    })

    component.selectBot('analyst')
    await vi.waitFor(() => expect(routes.analyst.listMessages).toHaveBeenCalledTimes(1))
    await fixture.whenStable()
    fixture.detectChanges()

    expect(routes.analyst.sendMessage).not.toHaveBeenCalled()
    expect(element.querySelector('.message.user')).toBeNull()
    expect(element.querySelector('.message:not(.user)')?.textContent)
      .toContain('Ciao, sono l’assistente.')
  })

  it('scrolls to the latest response while following the bottom', async () => {
    component.opened.set(true)
    await send()

    const messages = element.querySelector<HTMLElement>('.messages')!
    Object.defineProperties(messages, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 300 },
      scrollTop: { configurable: true, writable: true, value: 0 }
    })

    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Nuovo testo'
    })
    fixture.detectChanges()
    await fixture.whenStable()

    expect(messages.scrollTop).toBe(1000)
  })

  it('does not pull the view down after the user scrolls up', async () => {
    component.opened.set(true)
    await send()

    const messages = element.querySelector<HTMLElement>('.messages')!
    Object.defineProperties(messages, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 300 },
      scrollTop: { configurable: true, writable: true, value: 400 }
    })
    messages.dispatchEvent(new Event('scroll'))

    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Nuovo testo'
    })
    fixture.detectChanges()
    await fixture.whenStable()

    expect(messages.scrollTop).toBe(400)
  })

  it('keeps messages and answers separate for each bot', async () => {
    await send('Domanda per Analista');

    component.botId.set('detective');
    await send('Domanda per Ricercatore');

    // Analista risponde mentre è visibile Ricercatore.
    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Risposta Analista'
    });
    finish('analyst');

    expect(component.session().messages.map(message => message.text))
      .toEqual(['Domanda per Ricercatore']);

    component.botId.set('analyst');

    expect(component.session().messages.map(message => message.text))
      .toEqual(['Domanda per Analista', 'Risposta Analista']);

    expect(component.session().busy).toBe(false);

    component.botId.set('detective');
    expect(component.session().busy).toBe(true);
  });

  it('keeps receiving the response when the panel is closed', async () => {
    vi.spyOn(component, 'selectBot').mockResolvedValue()
    component.opened.set(true);
    await send();

    component.opened.set(false);

    routes.analyst.emit({
      associatedUserMessageId: 'u1',
      contentBlockIndex: 0,
      contentBlockDeltaIndex: 0,
      text: 'Risposta ricevuta a pannello chiuso'
    });
    finish();

    expect(component.session().messages.at(-1)?.text)
      .toBe('Risposta ricevuta a pannello chiuso');
    expect(routes.analyst.unsubscribe).not.toHaveBeenCalled();
  });

  it('handles an error in conversation creation', async () => {
    routes.analyst.create.mockResolvedValueOnce({
      data: null,
      errors: [{ message: 'Accesso negato' }]
    });

    await send();

    expect(component.session().busy).toBe(false);
    expect(component.session().error).toContain('Impossibile completare la risposta');
    expect(routes.analyst.sendMessage).not.toHaveBeenCalled();
    expect(element.querySelector('[role="alert"]')?.textContent)
      .toContain('Impossibile completare la risposta');
  });

  it('handles an error returned by sendMessage', async () => {
    routes.analyst.sendMessage.mockResolvedValueOnce({
      data: null,
      errors: [{ message: 'Invio rifiutato' }]
    });

    await send();

    expect(component.session().busy).toBe(false);
    expect(component.session().error).toContain('Impossibile completare la risposta');
  });

  it('handles a network error during sending', async () => {
    routes.analyst.sendMessage.mockRejectedValueOnce(
      new Error('Network error')
    );

    await send();

    expect(component.session().busy).toBe(false);
    expect(component.session().error).toContain('Impossibile completare la risposta');
  });

  it('unblocks the form and shows an error if streaming fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await send();

    routes.analyst.fail(new Error('Bedrock error'));
    fixture.detectChanges();

    expect(component.session().busy).toBe(false);
    expect(component.session().error).not.toBe('');
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('cancels all subscriptions when destroyed', async () => {
    await send();

    fixture.destroy();

    expect(routes.analyst.unsubscribe).toHaveBeenCalledTimes(1);
    expect(routes.detective.unsubscribe).not.toHaveBeenCalled();
  });

  it('does not open subscription if creation finishes after destruction', async () => {
    let resolveCreate!: (
      value: Awaited<ReturnType<typeof routes.analyst.create>>
    ) => void;

    routes.analyst.create.mockImplementationOnce(
      () => new Promise(resolve => {
        resolveCreate = resolve;
      })
    );

    component.text.set('Domanda');
    const sending = component.send();

    await vi.waitFor(() => expect(routes.analyst.create).toHaveBeenCalledTimes(1))
    fixture.destroy();

    resolveCreate({
      data: {
        id: 'late-conversation',
        sendMessage: routes.analyst.sendMessage,
        onStreamEvent: routes.analyst.onStreamEvent
      },
      errors: undefined
    });

    await sending;

    expect(routes.analyst.onStreamEvent).not.toHaveBeenCalled();
    expect(routes.analyst.sendMessage).not.toHaveBeenCalled();
  });
});