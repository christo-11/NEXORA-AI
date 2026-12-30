import { useEffect as effect } from "react";
import { ReactFlow, Background, useNodesState, type Node } from "@xyflow/react";

export default function Diagram({ steps }: { steps: string[] }) {
  const [nodes, setNodes, change] = useNodesState<Node>([]);
  effect(
    () =>
      setNodes(
        ["Selection", ...steps, "Approval", "Excel"].map((label, i) => ({
          id: String(i),
          position: { x: i * 195, y: 40 },
          data: { label },
        })),
      ),
    [steps],
  );
  return (
    <div className="diagram">
      <ReactFlow
        key={steps.join()}
        nodes={nodes}
        onNodesChange={change}
        edges={nodes.slice(1).map((_, i) => ({
          id: String(i),
          source: String(i),
          target: String(i + 1),
        }))}
        nodesConnectable={false}
        fitView
        minZoom={0.1}
      >
        <Background />
      </ReactFlow>
    </div>
  );
}
