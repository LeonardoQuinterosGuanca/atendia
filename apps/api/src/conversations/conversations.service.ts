import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ConversationStatus } from '../database/schema.js';
import {
  AnswerService,
  type AnswerEvent,
} from '../documents/answer.service.js';
import {
  ConversationsRepository,
  type ConversationMessage,
} from './conversations.repository.js';
import { RealtimeHub } from './realtime.hub.js';

export const HANDOFF_MESSAGE =
  'Le avisamos al equipo. Una persona te va a responder por acá.';
export const RELEASE_MESSAGE = 'Te vuelve a atender el asistente.';
export const CLOSE_MESSAGE = 'La conversación terminó. ¡Gracias por escribir!';

type MessageInput = Omit<
  Parameters<ConversationsRepository['addMessage']>[0],
  'conversationId'
>;

interface Agent {
  id: string;
  name: string;
  businessId: string;
}

/**
 * Conversaciones del widget, con la posibilidad de que una persona del
 * equipo tome el lugar del asistente. Cada cambio se guarda y después se
 * avisa en tiempo real al panel del negocio y al visitante.
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly repository: ConversationsRepository,
    private readonly answers: AnswerService,
    private readonly hub: RealtimeHub,
  ) {}

  start(businessId: string) {
    return this.repository.create(businessId);
  }

  async forVisitor(businessId: string, id: string, token: string) {
    const conversation = await this.repository.findForVisitor(
      businessId,
      id,
      token,
    );
    if (!conversation)
      throw new NotFoundException('Conversación no encontrada');
    return conversation;
  }

  async forBusiness(businessId: string, id: string) {
    const conversation = await this.repository.summary(businessId, id);
    if (!conversation)
      throw new NotFoundException('Conversación no encontrada');
    return conversation;
  }

  async history(businessId: string, id: string) {
    const conversation = await this.forBusiness(businessId, id);
    return { ...conversation, messages: await this.repository.messages(id) };
  }

  listActive(businessId: string) {
    return this.repository.listActive(businessId);
  }

  /**
   * Mensaje del visitante. Si lo atiende el asistente, devuelve la respuesta
   * en streaming (y la guarda al terminar); si lo atiende una persona, solo
   * lo guarda y avisa al panel.
   */
  async visitorMessage(
    businessId: string,
    id: string,
    token: string,
    text: string,
  ): Promise<
    | { mode: 'bot'; events: AsyncGenerator<AnswerEvent> }
    | { mode: 'human'; status: ConversationStatus }
  > {
    let conversation = await this.forVisitor(businessId, id, token);
    if (conversation.status === 'closed') {
      await this.repository.transition(businessId, id, ['closed'], {
        status: 'bot',
        assignedUserId: null,
      });
      conversation = await this.forBusiness(businessId, id);
    }
    await this.post(businessId, id, { role: 'visitor', text });
    await this.publishSummary(businessId, id);

    if (conversation.status === 'bot') {
      return { mode: 'bot', events: this.botAnswer(businessId, id, text) };
    }
    return { mode: 'human', status: conversation.status };
  }

  /** El visitante pide hablar con una persona. */
  async handoff(businessId: string, id: string, token: string) {
    const conversation = await this.forVisitor(businessId, id, token);
    if (conversation.status === 'waiting' || conversation.status === 'human') {
      return conversation; // ya estaba pedido: no se repite el aviso
    }
    await this.repository.transition(businessId, id, ['bot', 'closed'], {
      status: 'waiting',
      assignedUserId: null,
    });
    await this.post(businessId, id, { role: 'system', text: HANDOFF_MESSAGE });
    return this.publishSummary(businessId, id);
  }

  /** Una persona del equipo toma la conversación: el asistente deja de responder. */
  async take(agent: Agent, id: string) {
    const conversation = await this.forBusiness(agent.businessId, id);
    if (conversation.status === 'human') {
      if (conversation.assignedTo?.id === agent.id) return conversation;
      throw new ConflictException(
        `${conversation.assignedTo?.name ?? 'Otra persona'} ya está atendiendo esta conversación`,
      );
    }
    const taken = await this.repository.transition(
      agent.businessId,
      id,
      ['bot', 'waiting', 'closed'],
      { status: 'human', assignedUserId: agent.id },
    );
    if (!taken) {
      throw new ConflictException('Otra persona tomó esta conversación recién');
    }
    await this.post(agent.businessId, id, {
      role: 'system',
      text: `${agent.name} se sumó a la conversación.`,
    });
    return this.publishSummary(agent.businessId, id);
  }

  /** Respuesta de una persona del equipo. Si nadie la había tomado, la toma. */
  async agentMessage(agent: Agent, id: string, text: string) {
    const conversation = await this.forBusiness(agent.businessId, id);
    if (
      conversation.status !== 'human' ||
      conversation.assignedTo?.id !== agent.id
    ) {
      await this.take(agent, id);
    }
    const message = await this.post(agent.businessId, id, {
      role: 'agent',
      text,
      author: { id: agent.id, name: agent.name },
    });
    await this.publishSummary(agent.businessId, id);
    return message;
  }

  /** Devuelve la conversación al asistente. */
  async release(agent: Agent, id: string) {
    await this.forBusiness(agent.businessId, id);
    const released = await this.repository.transition(
      agent.businessId,
      id,
      ['waiting', 'human'],
      { status: 'bot', assignedUserId: null },
    );
    if (released) {
      await this.post(agent.businessId, id, {
        role: 'system',
        text: RELEASE_MESSAGE,
      });
    }
    return this.publishSummary(agent.businessId, id);
  }

  async close(agent: Agent, id: string) {
    await this.forBusiness(agent.businessId, id);
    const closed = await this.repository.transition(
      agent.businessId,
      id,
      ['bot', 'waiting', 'human'],
      { status: 'closed', assignedUserId: null },
    );
    if (closed) {
      await this.post(agent.businessId, id, {
        role: 'system',
        text: CLOSE_MESSAGE,
      });
    }
    return this.publishSummary(agent.businessId, id);
  }

  ticketForVisitor(businessId: string, conversationId: string) {
    return this.hub.issueTicket({
      kind: 'conversation',
      businessId,
      conversationId,
    });
  }

  ticketForBusiness(businessId: string) {
    return this.hub.issueTicket({ kind: 'business', businessId });
  }

  messages(id: string) {
    return this.repository.messages(id);
  }

  /** La respuesta del asistente, que además queda guardada en la conversación. */
  private async *botAnswer(
    businessId: string,
    id: string,
    question: string,
  ): AsyncGenerator<AnswerEvent> {
    for await (const event of this.answers.stream(
      businessId,
      question,
      'widget',
    )) {
      if (event.type === 'done') {
        await this.post(businessId, id, {
          role: 'bot',
          text: event.answer,
          sources: event.sources.map(({ documentName, page }) => ({
            documentName,
            page,
          })),
        });
        await this.publishSummary(businessId, id);
      }
      yield event;
    }
  }

  /** Guarda un mensaje y lo avisa: al panel siempre, al visitante si no lo escribió él. */
  private async post(
    businessId: string,
    conversationId: string,
    input: MessageInput,
  ): Promise<ConversationMessage> {
    const message = await this.repository.addMessage({
      conversationId,
      ...input,
    });
    const event = { type: 'message' as const, conversationId, message };
    this.hub.toBusiness(businessId, event);
    // El visitante ya ve lo que escribe y la respuesta del bot le llega por
    // el stream de su pedido: por el socket solo lo que no inició él.
    if (input.role === 'agent' || input.role === 'system') {
      this.hub.toConversation(conversationId, event);
    }
    return message;
  }

  /**
   * Avisa el estado actual: al panel, el resumen completo; al visitante, solo
   * el estado y el nombre de quien lo atiende.
   */
  private async publishSummary(businessId: string, id: string) {
    const conversation = await this.forBusiness(businessId, id);
    this.hub.toBusiness(businessId, { type: 'conversation', conversation });
    this.hub.toConversation(id, {
      type: 'status',
      status: conversation.status,
      agentName: conversation.assignedTo?.name ?? null,
    });
    return conversation;
  }
}
