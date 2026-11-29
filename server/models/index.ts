import { AppSetting } from './AppSetting.js';
import { Channel } from './Channel.js';
import { ChatMessage } from './ChatMessage.js';
import { Conversation } from './Conversation.js';
import { KnowledgeNote } from './KnowledgeNote.js';
import { Source } from './Source.js';
import { User } from './User.js';
import { Watch } from './Watch.js';

export { AppSetting, Channel, ChatMessage, Conversation, KnowledgeNote, Source, User, Watch };
// Cada modelo nuevo se agrega acá para que Sequelize lo registre.
export const models = [User, Watch, Source, KnowledgeNote, AppSetting, Channel, Conversation, ChatMessage];
