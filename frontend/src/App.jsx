
import { useEffect } from "react";
import { BrowserRouter } from "react-router-dom";

import AppRoutes from "./routes/AppRoutes";
import {
  connectSocket,
  disconnectSocket,
} from "./api/socket";

function App() {
  useEffect(() => {
    const token = localStorage.getItem("token");

    if (token) {
      connectSocket();
    }

    const handleStorageChange = (event) => {
      if (event.key === "token") {
        if (event.newValue) {
          connectSocket();
        } else {
          disconnectSocket();
        }
      }
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      disconnectSocket();
    };
  }, []);

  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
