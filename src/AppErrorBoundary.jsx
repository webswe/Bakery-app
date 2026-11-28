import React from "react";
import WorkspaceRecovery from "./WorkspaceRecovery.jsx";

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      failed: true,
      message: error?.message || "An unexpected error stopped this screen.",
    };
  }

  componentDidCatch(error, details) {
    console.error("Bakery Ledger could not render", error, details);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <WorkspaceRecovery message={this.state.message} />;
  }
}
