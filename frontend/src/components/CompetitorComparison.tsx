import React from 'react';

export const CompetitorComparison: React.FC = () => {
  const features = [
    ['Optimizes drive time', true, false, false, true],
    ['Optimizes total EV arrival time (drive + charge + wait)', false, false, false, true],
    ['Predicts charger queue wait time (ML)', false, false, false, true],
    ['Multi-stop corridor planning with SOC curve', false, false, false, true],
    ['ML uncertainty quantification (±σ, P10–P90)', false, false, false, true],
    ['Graceful infeasibility handling', false, false, false, true],
    ['Transparent AI validation (3 baselines + ablation)', false, false, false, true],
    ['Regenerative braking energy recovery', false, false, false, true],
    ['Battery temperature derating', false, false, false, true],
    ['Trip cost & CO₂ savings estimation', false, false, false, true],
  ];

  const Check = () => (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-green-100 font-bold text-green-600">
      ✓
    </span>
  );
  const Cross = () => (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-red-50 text-red-400">
      ✗
    </span>
  );

  return (
    <div className="my-6 rounded-xl border border-gray-100 bg-white p-6 shadow-lg">
      <h2 className="mb-2 text-2xl font-bold text-gray-800">
        🏆 Why RouteVedas Beats the Alternatives
      </h2>
      <p className="mb-4 text-sm text-gray-600">
        Feature-by-feature comparison with existing Indian EV solutions.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-gray-200 bg-gray-50">
              <th className="p-3 text-left font-semibold">Feature</th>
              <th className="p-3 font-semibold">Google Maps</th>
              <th className="p-3 font-semibold">Ather Grid</th>
              <th className="p-3 font-semibold">Tata Power EZ</th>
              <th className="bg-green-50 p-3 font-semibold text-green-700">RouteVedas</th>
            </tr>
          </thead>
          <tbody>
            {features.map((feature, index) => (
              <tr key={index} className="border-b border-gray-100">
                <td className="p-3 font-medium">{feature[0]}</td>
                <td className="p-3 text-center">{feature[1] ? <Check /> : <Cross />}</td>
                <td className="p-3 text-center">{feature[2] ? <Check /> : <Cross />}</td>
                <td className="p-3 text-center">{feature[3] ? <Check /> : <Cross />}</td>
                <td className="bg-green-50 p-3 text-center font-bold">{feature[4] ? <Check /> : <Cross />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 rounded-r border-l-4 border-blue-500 bg-blue-50 p-3 text-sm text-blue-800">
        <strong>💡 Key insight:</strong> Existing tools optimize one dimension. RouteVedas jointly
        optimizes all four constraints: distance, traffic, charger availability, and battery range.
      </div>
    </div>
  );
};
