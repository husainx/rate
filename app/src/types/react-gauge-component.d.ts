declare module "react-gauge-component" {
  import { FC } from "react";

  export interface GaugeArc {
    colorArray?: string[];
    subArcs?: Array<{ limit: number }>;
    padding?: number;
    width?: number;
  }

  export interface GaugePointer {
    type?: "arrow" | "blob";
    color?: string;
    length?: number;
    width?: number;
    animationDelay?: number;
    elastic?: boolean;
    animate?: boolean;
    animationDuration?: number;
  }

  export interface GaugeLabels {
    valueLabel?: {
      formatTextValue?: (value: number) => string;
      style?: {
        fontSize?: string;
        fill?: string;
        fontWeight?: string;
      };
    };
    tickLabels?: {
      type?: "inner" | "outer";
      ticks?: Array<{ value: number }>;
    };
    markLabel?: {
      marks?: Array<{ value: number }>;
    };
  }

  export interface GaugeComponentProps {
    id?: string;
    value: number;
    minValue?: number;
    maxValue?: number;
    type?: "radial" | "linear" | "semicircle";
    arc?: GaugeArc;
    pointer?: GaugePointer;
    labels?: GaugeLabels;
    className?: string;
    style?: React.CSSProperties;
  }

  const GaugeComponent: FC<GaugeComponentProps>;
  export default GaugeComponent;
}
