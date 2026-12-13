import { Route, Switch } from 'wouter';
import { AppProvider } from './lib/store';
import { LiveProvider } from './lib/live';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { SitePage } from './pages/SitePage';
import { PackPage } from './pages/PackPage';
import { WherePage } from './pages/WherePage';
import { GoingPage, HeadingPage, LiveRoute, SharedSpotRoute } from './pages/TripPages';
import { AccessPage, AwningCarePage, CreditsPage } from './pages/InfoPages';

export default function App() {
  return (
    <AppProvider>
      <LiveProvider>
      <Layout>
        <Switch>
          <Route path="/"><Home /></Route>
          <Route path="/site/:id">{(p) => <SitePage id={p.id} />}</Route>
          <Route path="/pack"><PackPage /></Route>
          <Route path="/where"><WherePage /></Route>
          <Route path="/spot"><SharedSpotRoute /></Route>
          <Route path="/going"><GoingPage /></Route>
          <Route path="/live/:id">{(p) => <LiveRoute id={p.id} />}</Route>
          <Route path="/heading"><HeadingPage /></Route>
          <Route path="/access"><AccessPage /></Route>
          <Route path="/credits"><CreditsPage /></Route>
          <Route path="/awning-care"><AwningCarePage /></Route>
          <Route>
            <div className="wrap"><p className="empty">Page not found. <a href="/">Back to all campsites and huts</a>.</p></div>
          </Route>
        </Switch>
      </Layout>
      </LiveProvider>
    </AppProvider>
  );
}
