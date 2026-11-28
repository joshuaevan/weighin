import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { Link, Route, Switch } from "wouter";
import "./styles.css";
import { queryClient } from "./lib/api";
import { useLiveUpdates } from "./lib/live";
import { needsLogin, useSignal } from "./lib/store";
import { Shell } from "./components/Shell";
import { Empty, btnClass } from "./components/ui";
import { Login } from "./screens/Login";
import { Inbox } from "./screens/Inbox";
import { SessionScreen } from "./screens/Session";
import { Decisions } from "./screens/Decisions";
import { DecisionScreen } from "./screens/Decision";
import { Captures } from "./screens/Captures";
import { Organize } from "./screens/Organize";

function App() {
  const locked = useSignal(needsLogin);
  useLiveUpdates();
  if (locked) return <Login />;
  return (
    <Shell>
      <Switch>
        <Route path="/" component={Inbox} />
        <Route path="/s/:n">{(p) => <SessionScreen key={p.n} n={p.n} />}</Route>
        <Route path="/d" component={Decisions} />
        <Route path="/d/:n">{(p) => <DecisionScreen key={p.n} n={p.n} />}</Route>
        <Route path="/captures" component={Captures} />
        <Route path="/organize" component={Organize} />
        <Route>
          <Empty
            title="Nothing lives here"
            body="That address doesn't match a session or a decision."
            action={
              <Link href="/" className={btnClass("secondary")}>
                Back to the inbox
              </Link>
            }
          />
        </Route>
      </Switch>
    </Shell>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
