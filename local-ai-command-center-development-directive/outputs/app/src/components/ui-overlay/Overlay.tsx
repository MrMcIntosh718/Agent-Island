import React, { useState } from 'react';

interface OverlayProps {
  timeOfDay: number;
  isLive: boolean;
  onPanic: () => void;
  onToggleHolidayLights: () => void;
}

export const Overlay: React.FC<OverlayProps> = ({
  timeOfDay,
  isLive,
  onPanic,
  onToggleHolidayLights,
}) => {
  const [buildingCount, setBuildingCount] = useState(3);
  const [agentCount, setAgentCount] = useState(1);

  return (
    <div className="fixed inset-0 pointer-events-none">
      {/* Top Badges */}
      <div className="absolute top-6 left-6 pointer-events-auto">
        <div className="bg-[#d4a017] text-white px-4 py-2 rounded-lg font-bold shadow-lg">
          Agent Island
        </div>
      </div>

      <div className="absolute top-6 right-6 pointer-events-auto">
        <div className="bg-[#4a3c2c] text-[#e8c9a1] px-4 py-2 rounded-lg shadow-lg flex flex-col items-end">
          <div className="flex items-center gap-2">
            <span className="font-bold">{Math.floor(timeOfDay)}:00</span>
            <span className="text-xs opacity-70">live local time</span>
          </div>
          <div className="text-xs italic">Golden hour · lights coming on</div>
        </div>
      </div>

      {/* Bottom Control Bar */}
      <div className="absolute bottom-0 left-0 right-0 p-6 pointer-events-auto bg-gradient-to-t from-black/60 to-transparent">
        <div className="max-w-4xl mx-auto flex flex-col items-center gap-4">
          <div className="flex flex-wrap justify-center gap-4">
            <button
              onClick={onPanic}
              className="bg-red-700 text-white px-6 py-4 rounded-xl font-black shadow-xl hover:bg-red-800 transition-colors flex flex-col items-center justify-center"
            >
              <span className="text-xl">PANIC BUTTON</span>
              <span className="text-[10px] uppercase">wake & gather every agent</span>
            </button>

            <div className="flex items-center gap-2 bg-[#3a4a5e] px-4 py-4 rounded-xl font-bold shadow-xl hover:bg-[#4a5a7e] transition-colors">
              <button
                onClick={() => setBuildingCount(Math.max(0, buildingCount - 1))}
                className="text-xl px-2 text-white"
              >
                -
              </button>
              <span className="text-xl">{buildingCount} Building</span>
              <button
                onClick={() => setBuildingCount(buildingCount + 1)}
                className="text-xl px-2 text-white"
              >
                +
              </button>
            </div>

            <div className="flex items-center gap-2 bg-[#3a4a5e] px-4 py-4 rounded-xl font-bold shadow-xl hover:bg-[#4a5a7e] transition-colors">
              <button
                onClick={() => setAgentCount(Math.max(0, agentCount - 1))}
                className="text-xl px-2 text-white"
              >
                -
              </button>
              <span className="text-xl">{agentCount} Agent</span>
              <button
                onClick={() => setAgentCount(agentCount + 1)}
                className="text-xl px-2 text-white"
              >
                +
              </button>
            </div>

            <button
              onClick={onToggleHolidayLights}
              className="bg-[#4a4a4a] text-white px-6 py-4 rounded-xl font-bold shadow-xl hover:bg-[#5a5a5a] transition-colors flex flex-col items-center justify-center"
            >
              <span className="text-xl">Holiday lights</span>
            </button>
          </div>

          <div className="w-full max-w-lg flex flex-col items-center gap-2">
            <div className="w-full flex items-center gap-4">
              <span className="text-white">🌙</span>
              <input
                type="range"
                min="0"
                max="24"
                step="0.1"
                value={timeOfDay}
                onChange={(e) => console.log(e.target.value)}
                className="w-full h-2 bg-gray-600 rounded-lg appearance-none cursor-pointer accent-white"
              />
              <span className="text-white">☀️</span>
            </div>
            <div className="flex items-center gap-4">
              <p className="text-white text-xs italic">A first playable sketch to react to — drag to look around. Not yet connected to LM Studio, wiring the crew to your local models is the next chapter.</p>
              <div className="flex items-center gap-2 bg-black/50 px-3 py-1 rounded-full border border-white/20">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
                <span className="text-white text-xs font-bold">Live</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
```