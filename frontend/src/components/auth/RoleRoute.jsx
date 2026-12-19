import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button } from '../ui/button.jsx';
import { EmptyState } from '../ui/empty-state.jsx';

export function RoleRoute({ allowedRoles, children }) {
  const { user } = useAuth();

  if (!user || !allowedRoles.includes(user.role)) {
    return (
      <div className="py-10">
        <EmptyState
          icon={ShieldAlert}
          title="Access restricted"
          description="Your account role does not have permission to access this section. Contact your platform administrator if you believe this is an error."
          action={
            <Link to="/">
              <Button variant="outline" size="sm">
                Return to workspace
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  return children;
}
