import { MessageSquareText } from 'lucide-react';
import { Placeholder } from './Placeholder';

export const SnippetsTab = () => (
  <Placeholder title="No snippets yet" icon={<MessageSquareText size={20} strokeWidth={1.75} />}>
    Saved text snippets arrive in a later milestone.
  </Placeholder>
);
