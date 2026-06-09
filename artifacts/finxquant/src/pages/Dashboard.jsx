import React from 'react';
import { AgentProvider } from '@/lib/AgentContext';
import AgentHeader from '@/components/dashboard/AgentHeader';
import AccountStats from '@/components/dashboard/AccountStats';
import PnLBlock from '@/components/dashboard/PnLBlock';
import BiggestWinPanel from '@/components/dashboard/BiggestWinPanel';
import LivePnLChart from '@/components/dashboard/LivePnLChart';
import AgentControlPanel from '@/components/dashboard/AgentControlPanel';
import ExecutionCycle from '@/components/dashboard/ExecutionCycle';
import ForceGraphPanel from '@/components/dashboard/ForceGraphPanel';
import RobustnessMatrix from '@/components/dashboard/RobustnessMatrix';
import MonteCarloPanel from '@/components/dashboard/MonteCarloPanel';
import MemoryPanel from '@/components/dashboard/MemoryPanel';
import PortfolioScannerPanel from '@/components/dashboard/PortfolioScannerPanel';
import TickerBar from '@/components/dashboard/TickerBar';

export default function Dashboard() {
  return (
    <AgentProvider>
      <div className="h-full w-full flex flex-col bg-[hsl(220,15%,5%)] font-mono overflow-y-auto overflow-x-hidden">
        {/* SECTION 1: Agent identity + clock + live positions */}
        <AgentHeader />

        {/* SECTION 1b: Account stats row — P&L, Win Rate, LIQ Risk, sparkline */}
        <AccountStats />

        {/* SECTION 2: Portfolio equity + BTC chart + order book */}
        <PnLBlock />

        {/* SECTION 2b: Biggest Win stats + Live P&L chart */}
        <BiggestWinPanel />
        <LivePnLChart />

        {/* SECTION 2c: Agent control panel — START/STOP + real trading loop */}
        <AgentControlPanel />

        {/* SECTION 3: Execution cycle — synced to agent phase */}
        <ExecutionCycle />

        {/* SECTION 4: MIROFISH force graph — live signal nodes */}
        <div className="shrink-0" style={{ height: 290 }}>
          <ForceGraphPanel />
        </div>

        {/* SECTION 5: Robustness matrix */}
        <div className="shrink-0 border-t border-border/60" style={{ height: 225 }}>
          <RobustnessMatrix />
        </div>

        {/* SECTION 6: Monte Carlo histogram */}
        <div className="shrink-0 border-t border-border/60" style={{ height: 160 }}>
          <MonteCarloPanel />
        </div>

        {/* SECTION 7: Dynamic Portfolio Manager */}
        <PortfolioScannerPanel />

        {/* SECTION 8: MemPalace self-learn memory */}
        <MemoryPanel />

        {/* SECTION 9: Live scrolling ticker — BTC ETH SOL XRP DOGE */}
        <TickerBar />
      </div>
    </AgentProvider>
  );
}
