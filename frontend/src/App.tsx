import "./App.css";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import { useState } from "react";
import SideMenu from "./components/SideMenu";
import Questions from "./pages/Questions";
import Contact from "./pages/Contact";
import About from "./pages/About";
import Home from "./pages/Home";
import Rent from "./pages/RentVehicle";
import Login from "./pages/Login";
import Register from "./pages/Register";
import GeneralConditions from "./pages/GeneralConditions";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import Account from "./pages/Account";
import AdminHome from "./pages/AdminHome";
import AdminBookings from "./pages/AdminBookings";
import AdminPayments from "./pages/AdminPayments";
import AdminVehicles from "./pages/AdminVehicles";
import AdminCustomers from "./pages/AdminCustomers";
import AdminInquiries from "./pages/AdminInquiries";
import AdminFaqs from "./pages/AdminFaqs";
import AdminPaymentMethods from "./pages/AdminPaymentMethods";
import AdminLayout from "./components/admin/AdminLayout";
import AuthProvider from "./context/AuthProvider";
import ProtectedRoute from "./routes/ProtectedRoute";
import AdminRoute from "./routes/AdminRoute";
import CustomerRoute from "./routes/CustomerRoute";
import BookVehicle from "./pages/BookVehicle";
import MyBookings from "./pages/MyBookings";
import BookingDetail from "./pages/BookingDetail";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";

const AUTH_ROUTES = ["/login", "/register"];

function Layout() {
  const location = useLocation();
  const isAuthPage = AUTH_ROUTES.includes(location.pathname);
  const isAdminPage = location.pathname.startsWith("/admin");
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <>
      {!isAuthPage && !isAdminPage && <SideMenu open={isMenuOpen} setOpen={setIsMenuOpen} />}
      <div className="min-h-screen flex flex-col">
        {!isAuthPage && !isAdminPage && <Navbar />}

        <main className="flex-grow">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/questions" element={<Questions />} />
            <Route path="/rent" element={<Rent />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/general-conditions" element={<GeneralConditions />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/account" element={<ProtectedRoute><Account /></ProtectedRoute>} />
            <Route path="/admin" element={<AdminRoute><AdminLayout><AdminHome /></AdminLayout></AdminRoute>} />
            <Route path="/admin/bookings" element={<AdminRoute><AdminLayout><AdminBookings /></AdminLayout></AdminRoute>} />
            <Route path="/admin/payments" element={<AdminRoute><AdminLayout><AdminPayments /></AdminLayout></AdminRoute>} />
            <Route path="/admin/vehicles" element={<AdminRoute><AdminLayout><AdminVehicles /></AdminLayout></AdminRoute>} />
            <Route path="/admin/customers" element={<AdminRoute><AdminLayout><AdminCustomers /></AdminLayout></AdminRoute>} />
            <Route path="/admin/inquiries" element={<AdminRoute><AdminLayout><AdminInquiries /></AdminLayout></AdminRoute>} />
            <Route path="/admin/faqs" element={<AdminRoute><AdminLayout><AdminFaqs /></AdminLayout></AdminRoute>} />
            <Route path="/admin/payment-methods" element={<AdminRoute><AdminLayout><AdminPaymentMethods /></AdminLayout></AdminRoute>} />
            <Route path="/book/:slug" element={<CustomerRoute><BookVehicle /></CustomerRoute>} />
            <Route path="/account/bookings" element={<CustomerRoute><MyBookings /></CustomerRoute>} />
            <Route path="/account/bookings/:reference" element={<CustomerRoute><BookingDetail /></CustomerRoute>} />
          </Routes>
        </main>

        {!isAuthPage && !isAdminPage && <Footer />}
      </div>
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;