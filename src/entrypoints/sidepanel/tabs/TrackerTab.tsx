import { ClipboardList } from 'lucide-react';
import { Placeholder } from './Placeholder';

export const TrackerTab = () => (
  <Placeholder title="No applications yet" icon={<ClipboardList size={20} strokeWidth={1.75} />}>
    The tracker arrives in a later milestone.
  </Placeholder>
);
