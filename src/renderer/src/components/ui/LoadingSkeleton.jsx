import React from 'react'

const LoadingSkeleton = () => {
    return (
        <div className="flex-1 flex flex-col pt-12 max-w-[90%] mx-auto w-full px-6 md:px-10">
            {/* Title Skeleton */}
            <div className="h-10 w-2/3 bg-stone-200 dark:bg-neutral-800 rounded-lg mb-10 shimmer"></div>
            
            {/* Paragraph 1 */}
            <div className="space-y-4 mb-12">
                <div className="h-4 w-full bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-full bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-full bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-3/4 bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
            </div>

            {/* Paragraph 2 */}
            <div className="space-y-4 mb-12">
                <div className="h-4 w-full bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-full bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-5/6 bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-4/6 bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
            </div>

            {/* Paragraph 3 */}
            <div className="space-y-4">
                <div className="h-4 w-full bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-full bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
                <div className="h-4 w-2/3 bg-stone-100 dark:bg-neutral-800/50 rounded shimmer"></div>
            </div>

            <style>{`
                .shimmer {
                    position: relative;
                    overflow: hidden;
                }
                .shimmer::after {
                    position: absolute;
                    top: 0;
                    right: 0;
                    bottom: 0;
                    left: 0;
                    transform: translateX(-100%);
                    background-image: linear-gradient(
                        90deg,
                        rgba(255, 255, 255, 0) 0,
                        rgba(255, 255, 255, 0.2) 20%,
                        rgba(255, 255, 255, 0.5) 60%,
                        rgba(255, 255, 255, 0)
                    );
                    animation: shimmer 2s infinite;
                    content: '';
                }
                .dark .shimmer::after {
                    background-image: linear-gradient(
                        90deg,
                        rgba(255, 255, 255, 0) 0,
                        rgba(255, 255, 255, 0.05) 20%,
                        rgba(255, 255, 255, 0.1) 60%,
                        rgba(255, 255, 255, 0)
                    );
                }
                @keyframes shimmer {
                    100% {
                        transform: translateX(100%);
                    }
                }
            `}</style>
        </div>
    )
}

export default LoadingSkeleton
