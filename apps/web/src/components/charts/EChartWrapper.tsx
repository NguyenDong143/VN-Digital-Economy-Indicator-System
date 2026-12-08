"use client";

import React, { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart } from "echarts/charts";
import { GridComponent, LegendComponent, MarkAreaComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  CanvasRenderer,
]);

interface EChartWrapperProps {
  option: EChartsOption;
  height?: number;
  className?: string;
}

function applyReadableFont(option: EChartsOption): echarts.EChartsCoreOption {
  const fontFamily =
    typeof window !== "undefined"
      ? window.getComputedStyle(document.body).fontFamily || 'Inter, "Segoe UI", sans-serif'
      : 'Inter, "Segoe UI", sans-serif';
  return {
    ...option,
    textStyle: {
      fontFamily,
      ...(option.textStyle || {}),
    },
  } as echarts.EChartsCoreOption;
}

export function EChartWrapper({ option, height = 320, className = "" }: EChartWrapperProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const latestOptionRef = useRef(option);
  latestOptionRef.current = option;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el);
    chartRef.current = chart;
    chart.setOption(applyReadableFont(latestOptionRef.current), true);

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(applyReadableFont(option), true);
  }, [option]);

  return <div ref={containerRef} style={{ height }} className={`w-full ${className}`} />;
}
