
import { Routes, Route, Navigate } from "react-router-dom";

import Login from "../pages/auth/Login";
import Register from "../pages/auth/Register";

import ProtectedRoute from "./ProtectedRoute";

import UserDashboard from "../pages/user/UserDashboard";
import AdminDashboard from "../pages/admin/AdminDashboard";
import DriverDashboard from "../pages/driver/DriverDashboard";

const AppRoutes = () => {
    return (
        <Routes>

            {/* DEFAULT ROUTE */}
            <Route
                path="/"
                element={<Navigate to="/login" replace />}
            />

            {/* PUBLIC ROUTES */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            {/* ADMIN DASHBOARD */}
            <Route
                path="/admin"
                element={
                    <ProtectedRoute allowedRoles={["ADMIN"]}>
                        <AdminDashboard />
                    </ProtectedRoute>
                }
            />

            {/* OLD SECRET ADMIN ROUTE */}
            <Route
                path="/emergency-control-access"
                element={
                    <ProtectedRoute allowedRoles={["ADMIN"]}>
                        <AdminDashboard />
                    </ProtectedRoute>
                }
            />

            {/* DRIVER DASHBOARD */}
            <Route
                path="/driver"
                element={
                    <ProtectedRoute allowedRoles={["DRIVER"]}>
                        <DriverDashboard />
                    </ProtectedRoute>
                }
            />

            {/* USER DASHBOARD */}
            <Route
                path="/user"
                element={
                    <ProtectedRoute allowedRoles={["USER"]}>
                        <UserDashboard />
                    </ProtectedRoute>
                }
            />

        </Routes>
    );
};

export default AppRoutes;
