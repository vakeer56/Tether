import { Link } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { Button } from '../../components/ui/button.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { AdminDashboard } from './AdminDashboard.jsx';
import { FactoryDashboard } from './FactoryDashboard.jsx';
import { SupplierDashboard } from './SupplierDashboard.jsx';

export function DashboardPage() {
  const { user, organization } = useAuth();

  if (user?.role === 'admin') {
    return <AdminDashboard />;
  }

  if (!organization) {
    return (
      <div className="py-10">
        <EmptyState
          icon={Building2}
          title="Complete organization setup to access your dashboard"
          description="Register your factory, dealer, warehouse, or repair shop to view live downtime metrics, inventory capacity, and recovery activity."
          action={
            <Link to="/onboarding/organization">
              <Button size="sm">Register Organization</Button>
            </Link>
          }
        />
      </div>
    );
  }

  if (organization.type === 'factory') {
    return <FactoryDashboard />;
  }

  return <SupplierDashboard />;
}
