"use client";

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";
import { Line } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

type Props = {
  labels: string[];
  values: number[];
};

export default function ProfitLineChart({ labels, values }: Props) {
  const singlePoint = values.length === 1;
  const data = {
    labels,
    datasets: [
      {
        label: "Lucro líquido",
        data: values,
        tension: 0.25,
        borderColor: "#16c784",
        backgroundColor: "rgba(22,199,132,0.15)",
        // Com apenas 1 ponto no período, aumentar o marcador (senão parece “vazio”).
        pointRadius: singlePoint ? 4 : 2,
      },
    ],
  };

  const options: any = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx: any) => {
            const n = Number(ctx?.parsed?.y ?? 0);
            return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
          },
        },
      },
    },
    scales: {
      y: {
        ticks: {
          callback: (v: any) => {
            const n = Number(v ?? 0);
            return n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
          },
        },
      },
    },
  };

  return (
    <div style={{ height: 260 }}>
      <Line data={data} options={options} />
    </div>
  );
}
