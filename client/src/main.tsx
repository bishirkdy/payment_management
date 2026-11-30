import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import ChangePassword from "./ChangePassword";
import App from "./ui";
import "./styles.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: 1, staleTime: 10000 } },
        })
      }
    >
      <BrowserRouter>
        <App />
        <ChangePassword />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
