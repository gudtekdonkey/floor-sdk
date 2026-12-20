// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;





interface IFloorEscrow {






    struct EscrowStepIn {
        uint8 kind;
        bool proof;
        uint32 holdSecs;
        uint256 target;
        uint256 amount;
    }





    struct EscrowTerms {
        uint64 nonce;
        address asset;
        address payee;
        address fallback_;
        uint256 launchId;
        address askAsset;
        address askFrom;
        address askTo;
        int64 deadline;
        EscrowStepIn[] steps;
    }






    struct EscrowStepView {
        uint8 kind;
        uint8 state;
        uint8 proofState;
        uint32 holdSecs;
        int64 metAt;
        int64 proofEnds;
        uint256 target;
        uint256 amount;
        address paidBy;
        bytes32 proofHash;
    }

    struct EscrowView {
        address depositor;
        address asset;
        address payee;
        address fallback_;
        uint256 launchId;
        address askAsset;
        address askFrom;
        address askTo;
        int64 deadline;
        int64 openedAt;
        uint16 feeBps;
        uint8 n;

        bool live;
        uint256 volAtOpen;

        uint256 askHeld;
        EscrowStepView[] steps;


        uint8 volSrc;


        uint8[3] partyKinds;
    }



    struct EscrowStepState {
        bool met;
        bool armed;
        bool releasable;
        bool refundable;
        int64 releaseAt;
        uint256 value;
    }




    event EscrowOpened(
        bytes32 indexed id,
        address indexed depositor,
        uint64 nonce,
        address indexed payee,
        address fallback_,
        address asset,
        uint256 amount,
        uint256 launchId,
        address askAsset,
        address askFrom,
        address askTo,
        int64 deadline,
        uint16 feeBps,
        uint256 volAtOpen,
        EscrowStepIn[] steps,
        uint8[3] partyKinds
    );


    event EscrowArmed(bytes32 indexed id, uint8 step, uint256 value, int64 at);

    event EscrowPaid(bytes32 indexed id, uint8 step, address indexed payer, uint256 askAmount);


    event EscrowReleased(bytes32 indexed id, uint8 step, address indexed to, uint256 amount, uint256 fee, uint8 partyKind);

    event EscrowCollected(bytes32 indexed id, address indexed to, address askAsset, uint256 amount, uint8 partyKind);

    event EscrowRefunded(bytes32 indexed id, address indexed to, uint256 amount, uint8 mask, uint8 partyKind);


    event EscrowConceded(bytes32 indexed id, uint8 step, uint8 direction, address by, address to, uint256 amount, uint256 fee);

    event EscrowStepCancelled(bytes32 indexed id, uint8 step, address to, uint256 amount);

    event EscrowProofSubmitted(bytes32 indexed id, uint8 step, bytes32 proofHash, uint8 state, int64 ends);

    event EscrowObjected(bytes32 indexed id, uint8 step);

    event EscrowClosed(bytes32 indexed id);

    event EscrowOpenSet(bool open);






    error EscrowSwitch();

    error EscrowExists();



    error EscrowSteps();

    error EscrowParties();


    error EscrowAsset();

    error EscrowLaunch();

    error EscrowDeadline();

    error EscrowNotFound();

    error EscrowDone();

    error EscrowTarget();

    error EscrowNotArmed();

    error EscrowTooSoon();

    error EscrowExpired();

    error EscrowNotExpired();


    error EscrowKind();

    error EscrowFunding();


    error EscrowOverflow();




    error EscrowParty();

    error EscrowProofNotRequired();

    error EscrowProofState();

    error EscrowWindowClosed();

    error EscrowNoObjectionLeft();

    error EscrowNotProven();





    function escrowOpen(EscrowTerms calldata t) external payable returns (bytes32 id);

    function escrowArm(bytes32 id, uint8 step) external;

    function escrowRelease(bytes32 id, uint8 step) external;


    function escrowPay(bytes32 id, uint8 step) external payable;

    function escrowCollect(bytes32 id) external;

    function escrowRefund(bytes32 id) external;


    function escrowConcede(bytes32 id, uint8 step, uint8 direction) external;

    function escrowCancelStep(bytes32 id, uint8 step) external;

    function escrowSubmitProof(bytes32 id, uint8 step, bytes32 proofHash) external;

    function escrowObject(bytes32 id, uint8 step) external;

    function setEscrowOpen(bool open) external;



    function escrowOf(bytes32 id) external view returns (EscrowView memory);
    function escrowId(address depositor, uint64 nonce) external pure returns (bytes32);

    function escrowIsOpen() external view returns (bool);

    function escrowStepState(bytes32 id, uint8 step) external view returns (EscrowStepState memory);
}
