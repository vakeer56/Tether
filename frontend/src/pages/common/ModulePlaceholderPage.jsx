import { Layers } from 'lucide-react';
import { EmptyState } from '../../components/ui/empty-state.jsx';

export function ModulePlaceholderPage({ title, description, phase }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 text-xs text-slate-500">{description}</p>
      </div>
      <EmptyState
        icon={Layers}
        title={`${title} is scheduled for ${phase}`}
        description="The backend APIs for this module are ready. This frontend workspace shell is prepared for the upcoming implementation phase."
      />
    </div>
  );
}
