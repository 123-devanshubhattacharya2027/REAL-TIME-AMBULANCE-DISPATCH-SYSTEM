
import { Navigate } from "react-router-dom";

const ProtectedRoute = ({ children, allowedRoles }) => {
    const token = localStorage.getItem("token");

    let user = null;

    try {
        const storedUser = localStorage.getItem("user");
        user = storedUser ? JSON.parse(storedUser) : null;
    } catch (error) {
        console.error("Invalid user session:", error);
    }

    // No valid session
    if (!token || !user || !user.role) {
        localStorage.removeItem("token");
        localStorage.removeItem("user");

        return <Navigate to="/login" replace />;
    }

    // Validate role
    if (
        allowedRoles &&
        !allowedRoles.includes(user.role)
    ) {
        const roleRoutes = {
            USER: "/user",
            DRIVER: "/driver",
            ADMIN: "/admin",
        };

        return (
            <Navigate
                to={roleRoutes[user.role] || "/login"}
                replace
            />
        );
    }

    return children;
};

export default ProtectedRoute;
